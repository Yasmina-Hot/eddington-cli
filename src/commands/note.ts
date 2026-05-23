import type { Command } from "commander";
import { spawnSync } from "child_process";
import { writeFileSync, readFileSync, unlinkSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import * as db from "../lib/db.js";
import {
  printNotesList,
  printNoteDetail,
  printSuccess,
  printError,
  printInfo,
} from "../lib/formatter.js";
import readline from "readline";

export function registerNote(program: Command): void {
  const cmd = program.command("note").description("Create and manage research notes with full-text search");

  cmd
    .command("add <title> [content]")
    .description("Add a new research note (pipe content via stdin or pass as argument)")
    .option("-t, --tag <tags>", "Comma-separated tags")
    .action(async (title: string, content: string | undefined, opts: { tag?: string }) => {
      let body = content ?? "";

      if (!body && !process.stdin.isTTY) {
        const chunks: Buffer[] = [];
        for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
        body = Buffer.concat(chunks).toString("utf8").trim();
      }

      if (!body) {
        printError("No content provided. Pass content as argument or pipe via stdin.");
        printInfo('Example: eddington note add "My Note" "Content here"');
        process.exit(1);
      }

      const tags = opts.tag ? opts.tag.split(",").map(t => t.trim()) : [];
      const note = db.addNote(title, body, tags);
      printSuccess(`Note added [ID: ${note.id}]`);
    });

  cmd
    .command("list")
    .description("List all notes")
    .option("-t, --tag <tag>", "Filter by tag")
    .action((opts: { tag?: string }) => {
      const notes = db.listNotes(opts.tag);
      printNotesList(notes);
    });

  cmd
    .command("show <id>")
    .description("Show full note content")
    .action((id: string) => {
      const note = db.getNote(parseInt(id, 10));
      if (!note) {
        printError(`Note ${id} not found`);
        process.exit(1);
      }
      printNoteDetail(note);
    });

  cmd
    .command("search <query>")
    .description("Full-text search across all notes")
    .action((query: string) => {
      const notes = db.searchNotes(query);
      if (notes.length === 0) {
        printInfo(`No notes matching "${query}"`);
      } else {
        printNotesList(notes);
      }
    });

  cmd
    .command("tag <id> <tag>")
    .description("Add a tag to a note")
    .action((id: string, tag: string) => {
      try {
        db.tagNote(parseInt(id, 10), tag.trim());
        printSuccess(`Tagged note ${id} with #${tag}`);
      } catch (err) {
        printError(err instanceof Error ? err.message : String(err));
        process.exit(1);
      }
    });

  cmd
    .command("edit <id>")
    .description("Open note in $EDITOR for editing")
    .action((id: string) => {
      const note = db.getNote(parseInt(id, 10));
      if (!note) {
        printError(`Note ${id} not found`);
        process.exit(1);
      }
      const editor = process.env.EDITOR ?? "nano";
      const tmpFile = join(tmpdir(), `eddington-note-${note.id}.md`);
      writeFileSync(tmpFile, note.content, "utf8");

      const result = spawnSync(editor, [tmpFile], { stdio: "inherit" });
      if (result.error) {
        printError(`Failed to open editor: ${result.error.message}`);
        unlinkSync(tmpFile);
        process.exit(1);
      }

      const newContent = readFileSync(tmpFile, "utf8").trim();
      unlinkSync(tmpFile);

      if (newContent !== note.content) {
        db.updateNote(note.id, { content: newContent });
        printSuccess("Note updated");
      } else {
        printInfo("No changes made");
      }
    });

  cmd
    .command("delete <id>")
    .description("Delete a note")
    .option("-y, --yes", "Skip confirmation prompt")
    .action(async (id: string, opts: { yes?: boolean }) => {
      const note = db.getNote(parseInt(id, 10));
      if (!note) {
        printError(`Note ${id} not found`);
        process.exit(1);
      }
      if (!opts.yes) {
        const confirmed = await confirm(`Delete note "${note.title}"? [y/N] `);
        if (!confirmed) {
          printInfo("Cancelled");
          return;
        }
      }
      db.deleteNote(note.id);
      printSuccess(`Deleted note ${id}`);
    });
}

function confirm(prompt: string): Promise<boolean> {
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(prompt, answer => {
      rl.close();
      resolve(answer.toLowerCase() === "y" || answer.toLowerCase() === "yes");
    });
  });
}
