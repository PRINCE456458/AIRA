# AIRA local skills

The Chat composer (Add tools → Skills · Local tools) and Plugins → Skills expose thirteen deterministic browser utilities. Select a tool to draft a command, enter the data, and press Send. Commands are explicit: `/skill <id>` followed by the input on the next line. Unknown or malformed commands show an error, not a request to the configured AI provider.

| ID | Utility |
| --- | --- |
| discover | Search pinned repository reference metadata |
| text-metrics | Count characters, word segments, and lines |
| dedup | Remove exact duplicate lines |
| json | Validate and format JSON |
| markdown-check | Check headings and fenced block structure |
| markdown-outline | Extract the ATX heading outline |
| stats | Count, sum, mean, median, minimum, maximum |
| mask | Mask common personal-data patterns in Temporary Chat |
| csv | Inspect quoted CSV row widths and headers |
| checklist | Convert lines to a printable checklist |
| study | Allocate whole minutes across optionally weighted subjects |
| url | Inspect URL syntax without sending a request |
| compare | Compare positional lines of two text blocks |

Local outputs are displayed as literal text, not executable markup. Normal chat results are saved with the existing authenticated conversation mechanism. Pattern PII masking is a limited aid, not anonymization: use Temporary Chat, check the output manually, and do not enter private data in regular chat. Masking input is omitted from the transcript and subsequent AI requests are blocked for a masking session; use a new chat for provider conversations. Invalid commands stay in the composer and cannot silently fall back to an AI model.

The catalog is loaded only when explicitly opened or searched through `/skill discover`. It contains all 2,806 unique listed URLs in the 12 categories of the CC0 metadata snapshot, not 2,806 installed tools. No third-party repository code is installed, executed, endorsed, or assumed available. Each listed repository has its own license; metadata does not confer rights to the code.

Source: https://github.com/taishi-i/awesome-ChatGPT-repositories
Pinned commit: `26603b01221b566c85eb2afeba9c3479567775aa`
Input: `awesome-ChatGPT-repositories.json`; license: CC0-1.0, preserved in `awesome-chatgpt-repositories.LICENSE.txt`.
Regeneration:
```sh
python scripts/build_skill_catalog.py /path/to/pinned/awesome-ChatGPT-repositories.json public/static/skill-catalog.json
```

No schema change, API key, AI-provider call, external network action (apart from serving the bundled static catalog), or paid integration is required. Browser fixture and deterministic runtime tests can be run via `node tests/local_skills_runtime.cjs` and `node tests/local_skills_ui.cjs` (Playwright Core, isolated browser fixture).
