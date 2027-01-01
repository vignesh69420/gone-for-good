# Gone for Good

An agent that finds one customer's data in every corner of a shop, deletes it, and proves that it is gone.

Live: https://gone-for-good.vercel.app · Scores: https://gone-for-good.vercel.app/scores

Made for Future AGI Hacks by TeamOrbit. Track 1, best agent for a real job, built on [Omega](https://docs.futureagi.com).

## The problem

A customer writes "please delete my data". Somebody at the shop now has to look through orders, support chats, a shared mailbox, the courier's spreadsheet and log files. The customer signed one chat as "Kavi", gave only a phone number in another, and is named in a friend's message. There is a second customer with the same name. Invoices have to stay for the tax office. Miss one record and the promise is broken. Delete one too many and a stranger's data is lost.

A search-and-delete script does the easy half and harms people on the way. We built one to compare with. It is in [`src/baseline/script.ts`](src/baseline/script.ts), and its score stands next to the agent's on the scores page.

## Try it in a minute

1. Open the site. Pick a made-up customer, or write your own into the shop's records.
2. Watch five readers go through the shop's five systems. Approve the plan they bring back.
3. While it deletes, press **Pull the Plug**. The server process running the job ends on the spot. Another one picks the job up and finishes it.
4. Press **Open the Answer Key** and compare what you hid with what was found.

## How it works

```mermaid
flowchart TD
  L[Customer's letter] --> C[Code reads names, emails, numbers]
  C --> F[Five Omega finders, one per system, side by side]
  F -->|doubtful records| S[Second reader, who speaks for everyone else]
  F -->|new nickname, number or order| C
  S --> P[Rule book in code makes a plan]
  P --> H{A person approves}
  H --> D[Deletions, one journaled step each]
  D --> W[Final check, code only]
  W -->|something left| F
  W --> R[Receipt, then the agent deletes its own notes]
```

| Part | Who does it | Where |
| --- | --- | --- |
| Find records, tell two people with one name apart | The model, in Omega agents with search and read tools | [`src/agent/find.ts`](src/agent/find.ts) |
| Decide what happens to a record | Code: a short rule book | [`src/policy.ts`](src/policy.ts) |
| Say yes | A person | the page |
| Delete, exactly once, across crashes | Code, on Omega's durable task journal | [`src/agent/run.ts`](src/agent/run.ts), [`src/agent/journal.ts`](src/agent/journal.ts) |
| Prove it is gone | Code: no model | [`src/check/sweep.ts`](src/check/sweep.ts) |

### What keeps it from making things up

- **Every verdict needs a quote.** The report tool compares each quote with the record, letter for letter. A report that does not match is sent back with the reason.
- **The model has no delete button.** Its tools search, read and report. Text inside a record that tells it to delete things has nothing to press.
- **Doubt goes to a second reader, then to a person.** A record with no firm tie to the customer, or filed under another name, is never settled by one reader.
- **The final check does not ask a model.** It compares every record left in the shop with every way the customer appears, and every other record with a fingerprint taken before the first deletion.
- **The check does not trust the readers either.** When they call a record somebody else's and the customer's own number stands in it, a person has to decide.

### Stopping it halfway

Each reading and each deletion is a step in Omega's journal, kept in Postgres. A worker holds a run for four seconds at a time and renews its hold. When it dies, the hold runs out, and the next worker replays the finished steps and takes over the one that was cut off. A deletion and the note that it happened are saved in one transaction, so it can't be done twice or noted without being done. `tests/crash.test.ts` kills a real process with SIGKILL in the middle and checks this.

### Future AGI

- **Omega** runs the agents and the durable journal.
- **Tracing** sends each run to Future AGI as one trace: the five readers, the second reader, the person's yes, the deletions with any stop and restart, and the final check ([`src/agent/story.ts`](src/agent/story.ts)). Names on file, emails, phone numbers and addresses are masked before anything leaves, the same person always under the same stand-in, such as ‹name 3› ([`src/agent/trace.ts`](src/agent/trace.ts)).
- **Scores** come from 30 made-up people with an answer key. Twelve of them were written after the agent's instructions, and the instructions are not changed to fit them. In a scoring run the marks are the last step of the same trace.

### What the traces and scores made us fix

1. **Seven minutes of searching.** The steps of the first live run showed readers searching for single digits and for a dozen spellings long after they had found everything. Each reader now has a budget of searches, can look for several texts at once, and is told what is left. The same request now takes under a minute to plan.
2. **A mother's phone number.** In a scoring round the model took a number off a parcel because it was the customer's. It was also their mother's, and it was the mother's parcel. Code now checks whether a contact is somebody else's too before any word comes out ([`wordsToTake`](src/policy.ts)), and a test holds it there.

3. **Whose mail is a courier's mail?** The model only took the order number out of a courier's message about the customer's parcel. The instructions did not say that such a message is about the customer. Now they do.

One mark was our own mistake. A stranger's chat names the customer, and the answer key said to leave it as it was, although our rule is to take the name out. The agent took the name out, and that was marked as harm. We corrected that one entry of the key after the round of 1 January, 8:15 pm, and left that round's marks as they were.

Every round stays on the [scores page](https://gone-for-good.vercel.app/scores), also the ones with mistakes.

## Run it yourself

You need Node 22.18 or newer. No account or key is needed for a first look.

```bash
git clone https://github.com/vignesh69420/gone-for-good
cd gone-for-good
npm install
npm run build
npm start          # http://localhost:3000
```

Without a model key the readers are a scripted stand-in, and the page says so. To use the real model, copy `.env.example` to `.env.local` and set `AI_GATEWAY_API_KEY`.

```bash
npm test                        # matching, redaction, the final check, a killed process
npm run try                     # the whole story in a terminal, with a worker killed halfway
npm run score -- --unseen       # score the real model on the twelve unseen people
npm run score -- --script       # score the plain script
```

On Vercel, add a Postgres database (`DATABASE_URL`) and, for traces, `FI_API_KEY` and `FI_SECRET_KEY`. The schedule in `vercel.json` finishes runs whose page was closed.

## What it does not do

- The five systems of the sample shop live in one Postgres table, set apart by a column. A real shop would need a connector for each of its tools.
- The final check proves that none of the ways the customer is known to appear is left. It can't know about a name that no reader ever connected to them. That is what the scores measure.
- It does not reach backups, or copies at other companies.
- The demo keeps a sealed copy of each shop for 24 hours so that it can mark itself. A real shop would not have one.
- The mask for traces knows everyone on file. A stranger named only in the middle of somebody's message is not on file.
- The rule book has one legal rule: tax invoices stay, under section 36 of India's CGST Act. India's data protection rules also ask for some data and logs to be kept for a year from May 2027. That is not built in, and nothing here is legal advice.

## Where it came from

Everything in this repository was written after 15 December 2026, for this hackathon, with Claude Code. The agent itself runs on DeepSeek through Vercel AI Gateway. The shop and the people in it are invented, and their phone numbers start with 5, which no Indian mobile number does.

Built with Omega, Next.js, shadcn and UI SDK, the Geist typefaces, Postgres and PGlite. MIT licence.
