# Drop Smash!

A small HTML5 physics demo. Vases and gem jars stand on stone posts and wooden
shelves. Drag to move the crane along its arm (the dotted line shows where the
ball will land) and let go to drop the heavy ball. Whatever it hits hard
enough breaks, shelves tip over and pieces that fall off the stone base break
on the ground. Balls can be dropped one after another. Smash every target
before the balls run out.

**Play:** https://senihyildirim.github.io/drop-smash/

Three levels: Easy, Medium and Hard.

## Run locally

The game is plain static files with no build step. ES modules do not load from
`file://`, so start the small local server:

```
python serve.py
```

Then open http://localhost:8771.

## Handy URLs and tools

- `?level=1` … `?level=3` starts a level directly.
- `node tools/tune.mjs` runs the real physics in Node and reports how many
  balls a search needs per level and how often random drops win.

## Credits

- [planck.js](https://github.com/piqnt/planck.js) (MIT), vendored in `vendor/planck`.
- [three.js](https://threejs.org) (MIT), vendored in `vendor/three`.
- [Fredoka](https://fonts.google.com/specimen/Fredoka) font (OFL), vendored in `vendor/fonts`.

All models are generated in code (`src/models.js`) and all sounds are
synthesized with WebAudio (`src/audio.js`).
