# Monet in Pieces

A browser game about Claude Monet's paintings. Solve a jigsaw, hang the finished picture in your own museum, then step inside it and watch it move.

**[Play it here](https://monet-in-pieces.vercel.app)**

- **24 paintings, 6 levels**, from 12 pieces up to 150
- **A museum to fill**, with three rooms to look around
- **Living paintings**: step into any finished picture, look around, and go deeper. Water ripples, flags fly, the windmill turns, and each scene has its own sun.

## Play

Play online at [monet-in-pieces.vercel.app](https://monet-in-pieces.vercel.app), or download or clone the repository and open `index.html` in a browser. There is nothing to install and it works offline. Stepping inside a painting needs WebGL, which current browsers have.

If you prefer a local server:

```bash
python3 -m http.server 8123
```

Then open <http://localhost:8123>. Progress is saved in your browser, separately for each address you open the game from.

## How it's built

Plain HTML, CSS and JavaScript, with no libraries.

| Path | What it does |
| --- | --- |
| `js/paintings.js` | The paintings and levels |
| `js/puzzle.js` | Cutting and playing the jigsaws |
| `js/museum.js`, `js/frames.js` | The museum rooms and picture frames |
| `js/inside.js`, `js/scene-shader.js` | Stepping inside: movement, light, water, wind |
| `js/scenes/` | Generated scene data, one file per painting |
| `tools/` | Python scripts that generate the scenes (need Pillow and NumPy) |

To change a scene, edit its entry in `tools/build_scenes.py` and rebuild it:

```bash
python3 tools/build_scenes.py the-magpie
```

*Impression, Sunrise* has its own script, `tools/cut_impression_sunrise.py`.

## Credits

Paintings by Claude Monet (1840–1926). The picture files came from [claudemonetgallery.org](https://www.claudemonetgallery.org/). The movement, weather and light inside the scenes are interpretations, not part of the originals.
