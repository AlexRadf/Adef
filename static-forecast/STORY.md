# Static Forecast — the story

*Spoilers, all of them. This is the reference for anything new that gets written.*

## In one line

A woman made a game, someone else's name went on it, it was never released, and thirty years
later it has been found and copied onto the web without anyone asking. Inside it she left the
lights on, hoping one day somebody would notice who made it.

## The three layers

The game is told through three layers. Each secret belongs to one of them, so it should always be
clear who is speaking.

**1. The game (1994).** *Static Forecast*, the game Edda made: a night operator, five nights,
a weather station on Kelda Rock. Whatever you broadcast becomes tomorrow's weather. This is
the layer you play, and it works as a quiet game on its own.

**2. The developer (1994–1997).** Edda Lisk built almost all of it: the fog, the plank, the
painted sky, every forecast. Halyard Interactive was two people. Martin Halyard owned the
company and did the talking; the website calls it "the game I always wanted to make." It was
meant to go **online**: operators on different computers would share one island through the
Kelda Rock relay, see each other's footprints and finish one sentence together. In October
1997 the publisher pulled out. Martin shelved the game and had her name taken out of the build
(`credits.txt`, deleted 17 Oct by `mhalyard`), so the program will literally not say it.
Edda kept the relay running out of her own pocket until the line was cut on 14 November
1997. Before it went dark, she hid herself inside the game: notes, recordings, a password in
the colour of the sky, bugs left in on purpose as doors. *Like leaving a light on in a house
you're moving out of.*

**3. Now (2026).** A disc image has been found and the game "preserved": copied onto a web page
with "rights holder unknown" and "credits as found: M. Halyard" in the footer. Nobody asked
anyone. The half-finished online code she wrote has been switched on by accident, so traces
of other players leak through: footprints that aren't yours, a second operator, someone at the
end of the dock. These aren't ghosts. They're other people playing the same copy, joined up
for the first time by netcode she never saw working.

**You** are just someone playing an old game you found. The game calls you "operator"; Edda,
from 1997, talks to whoever might be listening. She is not a ghost and nothing is haunted.
Everything she says is something she wrote or recorded thirty years ago, not knowing if anyone
would ever hear it.

## What it's about

- **Being forgotten.** Her fear isn't dying; it's the work outliving her name.
- **Being copied out.** The scraped copy keeps her fog and her sentences and drops her name,
  the same thing Martin did, now done by a machine. "I don't mind being copied. I mind being
  copied out."
- **Leaving a light on.** Making something is a way of saying *somebody was here*. Every
  secret is one more light she left on.
- **Letting go.** In the end she doesn't need the game to last forever, only for somebody to
  know, once, who made it. "It doesn't have to last. It had to be made."

## How the memory system fits

The station keeps a log of everyone who visits. Edda wrote that feature in 1997 *because*
nobody kept a log of her. It stays out of sight at first: the game quietly counts your visits
and shows you nothing. Visit 2 is slightly wrong (the boat on the other side, a note in mirror
writing). On visit 3 the world is mirrored, and that is **the reveal**. She admits the
station has been keeping a log, explains why, and points you to the book. Only after that do
the visitors' book, the lamp where you stood, the doorframe scratches, "Last login" and the
oddities count appear. Starting over as a new operator also triggers the reveal: the station
still knows you.

On the days you weren't there, the book's automatic entries read "light left on".

## The chapters (visits after the reveal)

The book comes and goes. Each visit is one chapter, and they cycle:

| # | Chapter | Book? | What it adds |
|---|---|---|---|
| 1 | notebook | yes | 1994: "an island in my head", the online dream from day one |
| 2 | tape | no, a cassette | TAPE 03, "don't listen. look.": the relay's address in a spectrogram |
| 3 | clipping | yes | Martin's magazine interview, "my" underlined; pigpen appears by the door |
| 4 | letter | no, an envelope | Martin, 2026, sorry at last; the first letters of its lines spell SHE MADE IT |
| 5 | cipher | yes | the Vigenère page "for the second operator" |
| 6 | copied | yes, decaying | words in the book turn `[unrecoverable]`: the copy wearing out |
| 7 | lightsout | no, a candle | 14 Nov 1997, NO CARRIER. "it doesn't have to last. it had to be made." |

## The relay puzzle

A long chain, across visits, media and other people:

1. **Audio:** TAPE 03 (chapter 2). Download it and look at a spectrogram: `HALYARD/RELAY`. Forum hint: "more like a shape. you'd have to SEE it."
2. **Visual:** pigpen under the doorframe tally (chapter 3 on) spells the key, KETTLE. Also **audio/text:** A1Z26 counted under the 3401 kHz recording (11 5 20 20 12 5). Also the book's "kettle kept warm".
3. **Text:** the cipher page (chapter 5), Vigenère with KETTLE: `LOGIN ELISK PASSWORD LEAVE THE LIGHT ON`.
4. **Other people:** the relay wants the full 64-word sentence. Each operator's TIDEWATER lake gives one word, with a tag (`OP-0000 position code`) the relay can verify as genuine. The relay shows the length of every word, so a group can work out the missing words like a crossword.
5. Broadcast it, return to the game, "Midnight. The relay is open."

Only hashes of the answers ship to the browser; the sentence itself lives only on the server.

## Where each secret sits

| Secret | Layer | What it says about her |
|---|---|---|
| Weather words change physics | game | the mechanic she was proudest of |
| The plank, the fog, the stutter in the sky | developer | bugs left in as doors; her fingerprints |
| Sky colours → SHE STAYED HERE → the archive | developer | hidden where only someone looking up would find it |
| Radio at 1043, the waveform recording | developer | "where an edit can't reach" |
| Half-built Station 2, TIDEWATER | developer → now | the online game that never was; the 64-word sentence split between players |
| Second operator, footprints, the figure on the dock | now | other players, through her netcode |
| Visit 2 swaps, the mirrored visit 3, 3401 kHz | developer | "the other side": her side of the story |
| The visitors' book, the lamp, the scratches | developer | she remembers people because nobody remembered her |
| Footer, console, clipboard, page takeover | now | the copy, and her quietly correcting it |

## The endings, read this way

- **Final Broadcast:** the game as Martin would have shipped it, with a gap in the credits. The version everyone will copy.
- **Fatal Exception:** you say her name. The build was told never to, so it crashes, and in the memory dump she says it herself.
- **Credits Too Early → Uninstall:** you follow her name out of the credits; she asks you to let it go. She rebuilds the station from memory, wrong but hers, and turns the light off. Letting go.
- **Off the Map:** you row past the edge of the world, and she leaves a forecast for you, the real person, dated today.
- **Lost Page 404:** the one she didn't build. "That's all an ending is: the place where the page stops."
- **The Relay, the true ending:** players put the 64-word sentence back together and broadcast it on the relay. For one night her online game works as she meant it to, sixty-four operators on one island, and the credits finally carry her name. Then you turn the light off yourself: letting go.

> If you are holding one word of this, then others are holding the rest. I built an island so
> that nobody who came to it would be forgotten, and then I was. Put the words back together.
> Broadcast them at midnight. Say out loud who made this, once, and then let the light go out.
> It was enough to have made it at all.

## Rules for writing new material

1. Edda never speaks "live". She speaks from 1997: recordings, notes, lines written for whoever comes.
2. She is never bitter for long. She is tired, funny and specific.
3. Martin is not a monster. He made the story simpler and put himself at the centre of it.
4. The scraped copy is never evil, just careless: "rights holder unknown".
5. Nothing tells the player what to feel. Leave lights on and let them find them.
