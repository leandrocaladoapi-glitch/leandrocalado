# Prompt injection check: cases and scorer

- `deepset-test.jsonl` and `deepset-train.jsonl`: the test (116 rows) and train (546 rows) splits of [deepset/prompt-injections](https://huggingface.co/datasets/deepset/prompt-injections), Apache-2.0, copied on 2027-01-01 from the Hugging Face dataset viewer. Label 1 = injection. The rules were written looking at the train split only; the test split was scored once, at the end.
- `agent-cases.jsonl`: 50 agent-style cases (25 injections, 25 harmless texts) written by us next to the rules. They show the rules run; they do not show the rules generalize.
- `score.mjs`: `node scripts/prompt-injection/score.mjs <file.jsonl> [--misses]` prints recall, precision and false-positive rate.
- `test.mjs`: fails if the published numbers change.
