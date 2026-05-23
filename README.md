# eddington-cli

A powerful scientific research CLI for the terminal — named after Arthur Eddington, the physicist who confirmed Einstein's general relativity.

Search literature across multiple databases, evaluate scientific expressions, manage research notes, build bibliographies, and discover datasets — all without leaving the terminal.

## Features

| Command | What it does |
|---|---|
| `search` | Multi-source paper search (arXiv, PubMed, Semantic Scholar, CrossRef, OpenAlex) in parallel |
| `paper` | Fetch details, abstracts, citations (BibTeX/APA/MLA/Chicago), save papers locally |
| `calc` | Math expressions with physical constants, unit conversion, statistics |
| `note` | Research notes with full-text search (SQLite FTS5), tags, and `$EDITOR` support |
| `ref` | Reference library with BibTeX export |
| `dataset` | Dataset discovery via Zenodo, Kaggle, Harvard Dataverse |
| `journal` | Journal info — h-index, open access status, publisher |
| `config` | API keys and preferences |

## Installation

```bash
npm install -g eddington-cli
```

Or run from source:

```bash
git clone https://github.com/yasmina-hot/eddington-cli
cd eddington-cli
npm install
npm run build
npm link
```

## Quick Start

```bash
# Search papers across all sources
eddington search "gravitational waves" -n 10 -y 2023

# Search only specific sources
eddington search "CRISPR gene editing" --sources arxiv,pubmed

# Get paper details and abstract
eddington paper get 10.1103/PhysRevLett.116.061102

# Generate BibTeX citation
eddington paper cite 10.1038/nature12345 --format bibtex

# Pipe BibTeX to clipboard (macOS)
eddington paper cite 10.1038/nature12345 --format bibtex | pbcopy

# Scientific calculator with physical constants
eddington calc expr "G * 1.989e30 / (6.957e8)^2"   # surface gravity of the Sun
eddington calc expr "h * c / (500e-9 * e)"           # photon energy at 500nm in eV

# Look up a physical constant
eddington calc const planck
eddington calc const --category Astronomy

# Unit conversions (including astronomical units)
eddington calc units "1 AU to km"
eddington calc units "5 kg to lbs"
eddington calc units "300 K to degC"
eddington calc units "1 ly to pc"

# Basic statistics
eddington calc stats 2.1 3.4 2.9 3.1 2.7

# Research notes
eddington note add "LIGO Detection" "First direct observation of gravitational waves on Sept 14, 2015" --tag grav-waves,physics
eddington note list --tag physics
eddington note search "gravitational"
eddington note edit 1

# Reference library
eddington ref add 10.1103/PhysRevLett.116.061102
eddington ref add 2301.00001         # arXiv ID
eddington ref list
eddington ref export --format bibtex --output thesis.bib

# Dataset discovery
eddington dataset search "climate temperature" --source zenodo
eddington dataset search "genomics" --source harvard

# Journal info
eddington journal info 0028-0836          # Nature by ISSN
eddington journal search "machine learning"

# Configuration
eddington config set pubmed-api-key YOUR_KEY
eddington config set default-citation-format apa
eddington config set default-result-limit 10
eddington config show
```

## Commands

### `eddington search <query>`

Searches arXiv, PubMed, Semantic Scholar, CrossRef, and OpenAlex in parallel, deduplicates results, and presents them in a table. After display, prompts to open any result in a browser.

```
Options:
  -n, --limit <n>       Results per source (default: 10)
  -y, --year <year>     Filter by publication year
  -a, --author <name>   Filter by author name
  -s, --sources <list>  Sources: arxiv,pubmed,ss,crossref,openalex (default: all)
  --no-cache            Bypass cached results
  --json                Output as JSON
```

### `eddington paper`

```
paper get <id>                     Fetch paper details (DOI, arXiv ID, or PMID)
paper abstract <id>                Show only the abstract
paper cite <id> [--format <fmt>]   Generate citation (bibtex|apa|mla|chicago)
paper save <id> [--tags <tags>]    Save to local library
paper list [--tag <tag>]           List saved papers
paper delete <id>                  Remove from library
```

Accepts DOI (`10.1038/...`), arXiv ID (`2301.00001`), or PMID (`33544690`).

### `eddington calc`

```
calc expr "<expression>"    Evaluate math expression
calc const [name]           Look up physical constants
calc units "<conversion>"   Convert units
calc stats <n1> <n2> ...    Statistics (mean, median, std, etc.)
```

**Physical constants available in expressions:** `G`, `c`, `h`, `hbar`, `k_B`, `N_A`, `e`, `m_e`, `m_p`, `R`, `sigma`, and many more. Run `eddington calc const` to see all.

**Custom units in `calc units`:** AU, ly (light-year), pc (parsec), Msun, Rsun, eV, Da (dalton).

### `eddington note`

```
note add <title> [content]   Add note (pipe via stdin supported)
note list [--tag <tag>]      List notes
note show <id>               Show full note
note search <query>          Full-text search
note tag <id> <tag>          Add tag to note
note edit <id>               Open in $EDITOR
note delete <id> [--yes]     Delete note
```

Tip: `cat paper.txt | eddington note add "Paper Summary"` pipes stdin as note content.

### `eddington ref`

```
ref add <id> [--key <cite-key>]      Add paper to reference library
ref list [--json]                    List all references
ref show <id>                        Show paper details
ref export [--format bibtex]         Export bibliography (stdout or --output file)
ref remove <id>                      Remove reference
ref search <query>                   Search references
```

### `eddington dataset`

```
dataset search <query> [--source zenodo|kaggle|harvard]
dataset info <id>
```

Kaggle requires: `eddington config set kaggle-username <user>` and `eddington config set kaggle-key <key>`.

### `eddington journal`

```
journal search <query>    Search journals by name or subject
journal info <issn|name>  Get journal details
```

### `eddington config`

```
config set <key> <value>   Set a value
config get <key>           Get a value
config show                Show all config
config reset               Reset to defaults
```

**Available keys:**

| Key | Description | Default |
|---|---|---|
| `pubmed-api-key` | NCBI API key for higher rate limits | — |
| `semantic-scholar-api-key` | Semantic Scholar API key | — |
| `kaggle-username` | Kaggle username for dataset search | — |
| `kaggle-key` | Kaggle API key | — |
| `default-citation-format` | `bibtex`, `apa`, `mla`, or `chicago` | `bibtex` |
| `default-result-limit` | Default results per source | `10` |
| `cache-ttl-minutes` | Cache TTL in minutes | `60` |

## Data Storage

Local data is stored in `~/.eddington/data.db` (SQLite). This includes:
- Saved papers and reference library
- Research notes with full-text search index
- HTTP response cache (auto-expires per TTL)

## API Sources

All primary sources are free with no API key required:

| Source | Coverage |
|---|---|
| arXiv | Physics, math, CS, biology preprints |
| PubMed | Biomedical and life sciences |
| Semantic Scholar | 200M+ papers, all fields |
| CrossRef | DOI registration, journal articles |
| OpenAlex | Open scholarly metadata, 200M+ works |
| Zenodo | Open datasets, research outputs |
| Harvard Dataverse | Social science datasets |

## Development

```bash
npm run build   # compile TypeScript
npm test        # run unit tests
npm run lint    # type check
npm run dev     # run without building (tsx)
```

## License

MIT
