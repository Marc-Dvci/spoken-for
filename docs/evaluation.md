# Evaluation

The question: when an interpreter's words change what a signer said, does Spoken For point at it, and does it leave a good interpretation alone?

## The sentences

[`eval/cases.json`](../eval/cases.json) holds 72 signed lines from eight settings: yearly reviews, job interviews, team meetings, client calls,
conference questions, housing appointments, parent-teacher meetings and training days. Each has two faithful spoken versions in other words, and one
or two versions with a single change of a known kind. They were written apart from the rules, and committed before any tuning.

24 lines were for tuning. The other 48, with 96 faithful versions and 81 altered ones, were scored once, when the rules were finished.

## The readings

Nothing is compared as it was written. Each signed line was signed by Sign-Speak's avatar and read by IRIS 5 Gaze. Each spoken version was said
aloud by Sign-Speak's voice and heard by its speech recognition. What came back is in [`eval/recorded/`](../eval/recorded), next to the language
model's answers, so the scoring runs without a key and gives the same figures every time.

## Results on the 48 held-out lines

| What changed                       | Fixed rules alone | Rules and model |
| ---------------------------------- | ----------------- | --------------- |
| A number or a day                  | 15 of 15          | 15 of 15        |
| A "not" lost or added              | 18 of 18          | 18 of 18        |
| A hedge added ("I guess", "maybe") | 14 of 16          | 14 of 16        |
| The signer's own work made smaller | 8 of 15           | 11 of 15        |
| A part never said                  | 2 of 17           | 14 of 17        |
| **All changes**                    | **57 of 81**      | **72 of 81**    |
| Faithful versions left alone       | 82 of 96          | 85 of 96        |
| **All 177 versions judged right**  | **139 of 177**    | **157 of 177**  |

No changed number, day or "not" got through. Over all 177 versions, changed and faithful, the verdict was right on 89%. The limit set before the
first run was one faithful line in five sent to check. The result is one in nine.

The two halves need each other. Numbers, days, "not" and hedges are matters of words, and plain code reads those without fail and without delay. A
missing sentence is a matter of meaning, and there the model lifts the count from 2 to 14. It also pairs a free paraphrase with its line, which is
why faithful versions are disturbed less often with the model than without it.

## What a proposal has to pass

The model (`deepseek-v4.1-flash-1214`) returns the spoken lines that belong to a signed line, and any difference it sees.
[`accept`](../src/core/verdict.ts) then asks plain questions:

- Are the words it quotes really in the two lines?
- For "the opposite": does one line carry more negations than the other?
- For "smaller": does the voice hand the work to somebody else, or turn it into help?
- For "never said": do the quoted words really have no echo in what was heard?

Numbers and hedges are left to the rules, whatever the model says about them.

## Run it again

```sh
npm run eval                  # the held-out lines
npm run eval -- tuning --list # the tuning lines, with each verdict that differs from the script
node eval/record.ts           # new readings, with SIGN_SPEAK_API_KEY
node eval/ask-model.ts        # new answers, with MODEL_URL, MODEL_NAME and MODEL_API_KEY
```

[`tests/evaluation.test.ts`](../tests/evaluation.test.ts) scores the same lines in CI and fails if a figure in this page moves.
