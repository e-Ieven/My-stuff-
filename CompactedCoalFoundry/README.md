# Compacted Coal Foundry

A tiny [ContentLib](https://github.com/Nogg-aholic/ContentLib) patch that moves the
**Compacted Coal** recipe from the **Assembler** to the **Foundry**.

- Recipe: 5x Coal + 5x Sulfur -> 5x Compacted Coal
- Cycle time: 12 s (unchanged) = 25/min in, 25/min out at 100% clock
- Unlock: unchanged (MAM Sulfur research tree)
- Only the producing machine changes. The Assembler can no longer select this recipe.

Note: power draw follows the machine, so a Foundry running this recipe draws the
Foundry's power (16 MW) instead of the Assembler's (15 MW). Production time and
item flow are identical.

## Prerequisites

1. Install **Satisfactory Mod Manager (SMM)** — it works on Linux out of the box.
2. Use it to install **Satisfactory Mod Loader (SML)** and **ContentLib**.
3. Launch the game once with ContentLib installed, then close it.

## Installation — Linux (Nobara / Fedora)

The patch file goes in `<game root>/FactoryGame/Configs/ContentLib/RecipePatches/`,
where `<game root>` is your Satisfactory install folder.

**Easiest GUI way:**
1. In Steam: Library -> right-click **Satisfactory** -> **Manage** -> **Browse local files**.
   This opens the game root in your file manager (Dolphin).
2. Navigate into `FactoryGame/Configs/ContentLib/RecipePatches/`
   (create the `ContentLib` and `RecipePatches` folders if they don't exist).
3. Create `Recipe_CompactedCoalFoundry.json` there with the file's content
   (use a plain text editor like Kate or KWrite).

**Terminal way (Steam default install):**
```bash
cd ~/.steam/steam/steamapps/common/Satisfactory/FactoryGame/Configs/ContentLib/RecipePatches
```
If that path doesn't exist, find your install first:
```bash
find ~/.steam ~/.local/share/Steam -maxdepth 5 -type d -name Satisfactory 2>/dev/null
```
Then create the folder and add the file:
```bash
mkdir -p <game root>/FactoryGame/Configs/ContentLib/RecipePatches
# save Recipe_CompactedCoalFoundry.json into that folder
```

Keep the first line of the JSON (starting with `//`) — it is the patch target,
not a comment to delete.

**Important — line endings:** ContentLib requires **CRLF** (Windows) line endings
and silently misbehaves with Linux LF endings. The copy in this repo is already
CRLF, but if you create the file yourself on Linux (e.g. by copy-pasting), convert
it once after saving:
```bash
sed -i 's/\r\?$/\r/' Recipe_CompactedCoalFoundry.json
```
Symptom of wrong line endings: the patch does nothing and/or the log shows curly
braces in unexpected places in `LogContentLib` errors.

## Installation — Windows

Place `Recipe_CompactedCoalFoundry.json` into:

```
<Satisfactory install>\FactoryGame\Configs\ContentLib\RecipePatches\
```

Example: `D:\Programs\EpicGamesGames\Satisfactory\FactoryGame\Configs\ContentLib\RecipePatches\`

## Verify

Start the game and open a Foundry: "Compacted Coal" is selectable with the same
5/5 -> 5 recipe and 12 s cycle. Existing Assemblers that had the recipe selected
will show no recipe selected; rebuild those lines with Foundries.

To revert, delete the JSON file and restart the game.

## How it works

The file is a ContentLib *patch* targeting the base-game recipe asset
`Recipe_Alternate_EnrichedCoal_C`. `ClearBuilders: true` replaces its producer
list with `Build_FoundryMk1` (Foundry). Every other field (ingredients, products,
`ManufacturingDuration`, schematic unlocks) is left untouched, so the recipe
behaves exactly as before, only in the Foundry. Both machines have 2 input ports
and 1 output port, so the recipe's 2 ingredients / 1 product fit both.

Docs: https://docs.ficsit.app/contentlib/latest/Features/Patching.html
