---
title: "What happens when you call an LLM: tokens, context and temperature"
label: Inside an LLM call
summary: "A language model scores every possible next token, picks one and repeats. A small open model shows each step, and why temperature, on models that still accept it, changes the pick but can't supply a missing fact."
category: ai
tags: [tokens, llm]
date: 2026-12-28
---

A language model writes an answer by repeating one step: score every piece of text it knows, pick one, append it, go again. Temperature, on the models that still accept it, controls how random the pick is and nothing else. I asked a small open model for the default of a PostgreSQL 18 setting, and none of 20 sampled answers had it, at low or high temperature. With the fact in the prompt, all 10 low-temperature answers did. So when an answer is wrong, check what the model was sent before you adjust the settings.

## Key points

- An answer is built one token at a time. The model I ran produces 49,152 scores for each token it writes.
- Temperature didn't supply a fact the model lacked. It did affect one the model could produce: PostgreSQL's default port appeared in 10 of 10 answers at 0.2 and in 1 of 10 at 1.2, with answers capped at 40 tokens.
- Some current hosted models reject temperature, so check the page for your model.
- The model sees only what is in the call. By default, the chat APIs I checked expect you to resend the conversation each time.
- The model doesn't check your prompt. Told that a setting defaults to `banana`, it said `banana` in 9 of 10 answers at temperature 0.2.

## The assistant is one function

The running example is a small assistant for PostgreSQL questions. This first version is a single call to SmolLM2-360M-Instruct, a model small enough to run on a laptop.

Install the libraries with `pip install torch transformers` (I used torch 2.16.0 and transformers 5.27.1). The first run downloads the model from Hugging Face. Save this as `assistant.py`:

```python
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

NAME = "HuggingFaceTB/SmolLM2-360M-Instruct"
tok = AutoTokenizer.from_pretrained(NAME)
model = AutoModelForCausalLM.from_pretrained(NAME, dtype=torch.bfloat16).eval()

def call(messages, temperature=0, max_tokens=80, seed=0):
    """temperature=0 means: always take the top token."""
    prompt = tok.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
    inputs = tok(prompt, return_tensors="pt", add_special_tokens=False)
    pick = {"do_sample": False}
    if temperature > 0:
        torch.manual_seed(seed)
        # top_p=1.0 and top_k=0 switch off two other limits on the candidates
        pick = {"do_sample": True, "temperature": temperature, "top_p": 1.0, "top_k": 0}
    out = model.generate(**inputs, **pick, max_new_tokens=max_tokens,
                         pad_token_id=tok.eos_token_id)
    new = out[0, inputs.input_ids.shape[1]:]
    return {
        "answer": tok.decode(new, skip_special_tokens=True),
        "input_tokens": inputs.input_ids.shape[1],
        "output_tokens": len(new),
        "stop_reason": "end" if int(new[-1]) == tok.eos_token_id else "length",
    }

def ask(question, **settings):
    return call([{"role": "user", "content": question}], **settings)

if __name__ == "__main__":
    print(ask("What is the default value of io_method in PostgreSQL 18?"))
```

The answer, laid out for reading:

```
answer: In PostgreSQL 18, the default value of the `io_method` parameter is `postgresql.io.io_method`.
input_tokens: 47
output_tokens: 32
stop_reason: end
```

It reads well, and it's wrong. The [PostgreSQL 18 documentation](https://www.postgresql.org/docs/18/runtime-config-resource.html) gives the default as `worker`.

## Your text becomes tokens

A **token** is a piece of text with a number, and it's the unit the model reads and writes. The question `How do I set shared_buffers in PostgreSQL?` has 7 words and becomes 13 tokens:

```
How| do| I| set| shared|_|buff|ers| in| Post|gre|SQL|?
```

The model received 43 tokens, though. Its [chat format](https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct/raw/main/tokenizer_config.json) added the other 30, including a system message I never wrote:

```
<|im_start|>system
You are a helpful AI assistant named SmolLM, trained by Hugging Face<|im_end|>
<|im_start|>user
How do I set shared_buffers in PostgreSQL?<|im_end|>
<|im_start|>assistant
```

Tokens matter to you for two reasons:

- **Price.** Hosted APIs commonly charge per token, with separate rates for input and output. Claude Opus 5.6, for example, [lists](https://platform.claude.com/docs/en/about-claude/pricing) $4 per million input tokens and $20 per million output tokens, before caching or batch discounts.
- **Space.** The **context window** is the most tokens a model can handle at once. For this model it's [8,192](https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct/raw/main/config.json). The prompt and the answer share it.

Each model family splits text its own way, so these counts apply only to this model.

## One step scores every token

Give the model `My favourite database is` and it doesn't return a sentence. It returns 49,152 scores, one for each token it knows. Converted to probabilities, the top five were:

| ' MySQL' | ' the' | ' SQL' | ' a' | ' Mongo' |
|---|---|---|---|---|
| 0.0818 | 0.0769 | 0.0562 | 0.0411 | 0.0320 |

To get a sentence, you pick a token, append it and ask again. This is the loop, always picking the top token. The script and its output are shortened from the ones I ran:

```python
import torch
from assistant import model, tok

ids = tok("My favourite database is", return_tensors="pt").input_ids
for step in range(12):
    with torch.no_grad():
        scores = model(ids).logits[0, -1]        # one score per known token
    best = int(scores.argmax())                  # pick the top one
    print(f"{step + 1:2}  read {ids.shape[1]:2} tokens, picked {tok.decode([best])!r}")
    if best == tok.eos_token_id:                 # the model says it is done
        break
    ids = torch.cat([ids, torch.tensor([[best]])], dim=1)   # append, go again
print(repr(tok.decode(ids[0])))
```

```
 1  read  4 tokens, picked ' MySQL'
 2  read  5 tokens, picked '.'
 3  read  6 tokens, picked ' I'
...
12  read 15 tokens, picked '0'
'My favourite database is MySQL. I have been using it for over 10'
```

For this prompt, the loop produced the same tokens as the library's own `generate()`.

The loop ends when the model picks its end token or reaches your limit. That's the `stop_reason` in the assistant: `end` or `length`. If it says `length`, the answer was cut off.

## Temperature and top-p change the pick

The alternative to taking the top token is **sampling**: drawing the next token at random, weighted by probability. Two common settings control the draw.

**Temperature** is a number that [divides the scores](https://raw.githubusercontent.com/huggingface/transformers/main/src/transformers/generation/logits_process.py) before they become probabilities. Here are the same scores at three temperatures:

| Temperature | ' MySQL' | ' the' | ' SQL' | ' a' | ' Mongo' |
|---|---|---|---|---|---|
| 0.2 | 0.5177 | 0.3788 | 0.0794 | 0.0166 | 0.0048 |
| 1.0 | 0.0818 | 0.0769 | 0.0562 | 0.0411 | 0.0320 |
| 1.5 | 0.0167 | 0.0160 | 0.0130 | 0.0105 | 0.0089 |

Low temperature favours the leaders, and high temperature gives the rest more of a chance. The order of all 49,152 tokens stayed the same, because dividing by a positive number can't reorder a list.

**Top-p** is a [cut-off on the running total](https://huggingface.co/docs/transformers/main/en/main_classes/text_generation). Start at the likeliest token, add up probabilities going down the list, and stop once the total reaches p. Only the tokens you passed can be drawn. At p = 0.9 and temperature 1.0, that left 1 candidate for `The capital of France is` and 1,119 for `My favourite database is`.

Both settings act after the model has produced its scores for this step, so they change the odds of the draw and not what the model computed. Later scores can still differ, because the token you pick becomes input to the next step.

You may not have these settings at all. Anthropic's API [returns an error](https://platform.claude.com/docs/en/build-with-claude/thinking/reference/configuration) for temperature and top-p on every model from API version `2026-10-21`. OpenAI says to [remove both](https://developers.openai.com/api/docs/guides/deployment-checklist) unless reasoning effort, a setting for how much the model works through before answering, is `none`. Some of its models don't offer `none`.

## On the VACUUM question, low temperature gave similar answers, several of them wrong

I drew ten answers to `What does VACUUM do in PostgreSQL?` at each of two temperatures, with up to 40 new tokens per answer.

| Temperature | Distinct answers | Distinct openings (first five tokens) |
|---|---|---|
| 0.2 | 10 of 10 | 1 of 10 |
| 1.2 | 10 of 10 | 6 of 10 |

Even at 0.2, no two answers were identical. They all opened the same way and read well, but two said VACUUM removes rows or data blocks that are in use, and another said it scans all rows and deletes them. It actually [reclaims the storage of dead tuples](https://www.postgresql.org/docs/18/sql-vacuum.html), meaning dead row versions. At 1.2 the text often fell apart. One complete answer was `Ask, respond`.

To try this yourself, change the seed on each call, because the same seed repeats the same draw:

```python
from assistant import ask

for seed in range(10):
    print(ask("What does VACUUM do in PostgreSQL?",
              temperature=0.2, max_tokens=40, seed=seed)["answer"])
```

I drew each set of ten as one batch from seed 0, so expect different texts from mine.

## The missing fact had to go in the prompt

Back to `io_method`. The model was [uploaded in October 2024](https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct/commits/main), almost a year before PostgreSQL 18 [came out in September 2025](https://www.postgresql.org/docs/18/release-18.html), so it's unlikely to have seen this default.

I put one sentence in front of the question and used a text search to count the answers containing the value, out of 10. Answers were again capped at 40 new tokens:

| Prompt | Value counted | Temperature 0.2 | Temperature 1.2 |
|---|---|---|---|
| Question only | `worker` | 0 | 0 |
| `In PostgreSQL 18, io_method defaults to worker.` + question | `worker` | 10 | 7 |
| `In PostgreSQL 18, io_method defaults to banana.` + question | `banana` | 9 | 0 |
| `What is the default port of PostgreSQL?` | `5432` | 10 | 1 |

One of the 7 uses `worker` about something else, so 6 state it as the default.

The last row is a control: the model can produce some PostgreSQL facts. The port turned up far less often at 1.2, though the 1 is a lower bound, because one of the nine misses was cut off after `port 54`. Neither temperature supplied the missing fact.

The `banana` row is a warning. At 0.2 the model mostly repeated what it was given, so whatever you put in the prompt has to be right. At 1.2 no answer said `banana`, and these runs don't show why. Without the fact, all ten answers at 0.2 stated a wrong value, and none said it didn't know.

## A second call starts from nothing

I sent `I run PostgreSQL 16.` and then, in a separate call, `Which version do I run?` The reply was about TensorFlow. Nothing from the first call carried over.

A chat works because the caller sends the earlier messages again. Anthropic's documentation [says](https://platform.claude.com/docs/en/build-with-claude/working-with-messages) its Messages API is stateless by default. When OpenAI stores the conversation for you, it still [bills the earlier messages as input tokens](https://developers.openai.com/api/docs/guides/conversation-state.md) on each call.

Resending wasn't enough for this small model to answer well. It mostly apologised or changed the subject. So I added a follow-up test. All three versions I tried start with 1, so I wrote the reply up to that digit, `You run PostgreSQL version 1`, and looked at which digit the model favoured next. After `I run PostgreSQL 16.` it should be 6. Each history also included a neutral reply, `Noted. What would you like to know?`

| History sent | Most likely next digit | Probability |
|---|---|---|
| None | 2 | 0.231 |
| `I run PostgreSQL 16.` | 6 | 0.863 |
| `I run PostgreSQL 14.` | 4 | 0.856 |
| `I run PostgreSQL 11.` | 1 | 0.877 |

The favoured digit followed the history, because the history was part of the input. It's like a stateless web service where the client carries the state, except that the same request can return a different answer.

Resending also adds up. A four-turn chat with short, hand-written replies took 324 input tokens in total with the history, and 150 with the same four messages sent alone.

## The same parts in Amazon Bedrock

I haven't tested this part; it comes from the documentation. Bedrock's [Converse API](https://docs.aws.amazon.com/bedrock/latest/userguide/conversation-inference.html) takes a list of `messages`, and you include the earlier ones to keep the context. `inferenceConfig` holds `maxTokens`, `temperature`, `topP` and `stopSequences`. The response reports a `stopReason` and token counts under `usage`. A model behind Converse may not accept every setting, so check its page.

## What these runs don't show

- **How good larger models are.** This one is very small and its answers are poor. I didn't test a hosted model.
- **Error rates.** Ten samples from one seed illustrate an effect. They don't measure how often it happens.
- **Guaranteed repeatability.** Taking the top token gave the same VACUUM answer three times out of three. On the France prompt, though, two tokens had exactly the same top score at one step, and my loop and `generate()` ended up with different text. So don't rely on identical output.

I ran everything on Python 3.13.5, on CPU, in a laptop container with 4 CPUs and 2 GB of memory.

## What to check when an answer is wrong

1. Read the stop reason. If it's the length limit, the answer was cut off.
2. Look at the full input, including any text the chat format added.
3. Ask whether the fact is in that input. If it's recent, or specific to your system, assume the model doesn't have it and add it.
4. Check that what you added is true.
5. In a chat, confirm that the earlier messages were sent.
6. Only then look at temperature or top-p, if your model accepts them.

## References

1. [PostgreSQL 18 documentation: Resource Consumption](https://www.postgresql.org/docs/18/runtime-config-resource.html). PostgreSQL Global Development Group, version 18.
2. [PostgreSQL 18 release notes](https://www.postgresql.org/docs/18/release-18.html). PostgreSQL Global Development Group, 25 September 2025.
3. [PostgreSQL 18 documentation: VACUUM](https://www.postgresql.org/docs/18/sql-vacuum.html). PostgreSQL Global Development Group, version 18.
4. [SmolLM2-360M-Instruct model configuration](https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct/raw/main/config.json). Hugging Face, main branch, checked 28 December 2026.
5. [SmolLM2-360M-Instruct tokenizer configuration](https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct/raw/main/tokenizer_config.json). Hugging Face, main branch, checked 28 December 2026.
6. [SmolLM2-360M-Instruct commit history](https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct/commits/main). Hugging Face, checked 28 December 2026.
7. [Transformers source: logits_process.py](https://raw.githubusercontent.com/huggingface/transformers/main/src/transformers/generation/logits_process.py). Hugging Face, main branch, checked 28 December 2026.
8. [Transformers documentation: text generation](https://huggingface.co/docs/transformers/main/en/main_classes/text_generation). Hugging Face, main branch, checked 28 December 2026.
9. [Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing). Anthropic, checked 28 December 2026.
10. [Claude thinking configuration: sampling parameters](https://platform.claude.com/docs/en/build-with-claude/thinking/reference/configuration). Anthropic, checked 28 December 2026.
11. [Working with messages](https://platform.claude.com/docs/en/build-with-claude/working-with-messages). Anthropic, checked 28 December 2026.
12. [Deployment checklist](https://developers.openai.com/api/docs/guides/deployment-checklist). OpenAI, checked 28 December 2026.
13. [Conversation state](https://developers.openai.com/api/docs/guides/conversation-state.md). OpenAI, checked 28 December 2026.
14. [Amazon Bedrock User Guide: Converse API](https://docs.aws.amazon.com/bedrock/latest/userguide/conversation-inference.html). AWS, checked 28 December 2026.