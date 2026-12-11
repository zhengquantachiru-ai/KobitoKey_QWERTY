# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this repo is

ZMK firmware user-config for **KobitoKey**, a 40-key (4x10) split keyboard on two Seeed XIAO nRF52840 (`seeeduino_xiao_ble`) boards, each half with a PMW3610 trackball. There is no application code — only devicetree, Kconfig, and keymap files. Comments in the config are in Japanese.

## Building

There is no local build setup. Firmware is built by GitHub Actions ([.github/workflows/build.yml](.github/workflows/build.yml)) on every push/PR via ZMK's reusable `build-user-config.yml@v0.3`. Download the `.uf2` artifacts from the workflow run. The build matrix is [build.yaml](build.yaml):

- `KobitoKey_left rgbled_adapter` + snippet `studio-rpc-usb-uart` (central, ZMK Studio enabled)
- `KobitoKey_right rgbled_adapter` (peripheral)
- `settings_reset`

Remotes: `origin` is the user's own fork (`zhengquantachiru-ai/KobitoKey_QWERTY`), `upstream` is the original author's repo (`juichi50iii/KobitoKey_QWERTY`). Never push to `upstream`. Commit or push to `origin` only when the user asks, on a work branch (not `main`); pushing any branch triggers the firmware build. A local build would require a full west/Zephyr toolchain (`west init -l config && west update && west build -b seeeduino_xiao_ble -- -DSHIELD="KobitoKey_left rgbled_adapter" -DZMK_CONFIG=<abs path>/config`).

## Pinned dependencies ([config/west.yml](config/west.yml))

Everything is pinned to the ZMK **v0.3** line; keep these in sync when upgrading (the workflow ref in build.yml too):
- `zmkfirmware/zmk` @ v0.3
- `badjeff/zmk-pmw3610-driver` @ zmk-0.3 — provides `CONFIG_PMW3610_*` and `pixart,pmw3610`
- `hsgw/zmk-feature-sensor_rotation` @ main — provides `zmk,input-processor-sensor-rotation`
- `caksoylar/zmk-rgbled-widget` @ v0.3 — provides the `rgbled_adapter` shield and `CONFIG_RGBLED_WIDGET_*`

## Architecture

Shield files live in [config/boards/shields/KobitoKey/](config/boards/shields/KobitoKey/) ([config/zephyr/module.yml](config/zephyr/module.yml) sets `board_root: .` so ZMK finds them).

**Matrix / transform** — [kobitokey.dtsi](config/boards/shields/KobitoKey/kobitokey.dtsi) defines one 4x5 col2row matrix shared by both halves and a 4x10 `default_transform`; the right overlay sets `col-offset = <5>`. Key positions are therefore 0–39, row-major, left half = cols 0–4, right half = cols 5–9. Combos and `excluded-positions` reference these indices.

**Physical layout** — both [KobitoKey-layouts.dtsi](config/boards/shields/KobitoKey/KobitoKey-layouts.dtsi) (key geometry) and kobitokey.dtsi (kscan + transform, `chosen`) declare a root node named `physical_layout_0`; devicetree merges them into one node. Key order in `keys` must match keymap binding order. [config/KobitoKey.json](config/KobitoKey.json) is a separate layout description for external keymap editors.

**Trackballs / input pipeline** — the left half is the BLE central:
- Left trackball (`tb_left`, cpi 200, on the central) → `tb_left_listener` → rotated -24°, scaled, mapped to **scroll** (with X/Y invert).
- Right trackball (`tb_right`, cpi 600, on the peripheral) → sent over split as `tb_right_split` (Y inverted on the peripheral side) → `tb_right_listener` on the central → rotated +24° → `zip_temp_layer 3 5000` = **auto-mouse layer 3** for 5 s, not triggered within 350 ms of a keypress (`require-prior-idle-ms`).
- `zip_temp_layer` `excluded-positions` (in [KobitoKey_left.overlay](config/boards/shields/KobitoKey/KobitoKey_left.overlay)) lists keys that do not exit the auto-mouse layer — update it if the mouse-button positions in layer 3 move.
- Both sensor-rotation nodes are defined in the left overlay because all input processing happens on the central.

**Config split** — behavior that only the central runs (Studio, battery proxy, RGB LED widget layer colors, sensor rotation, keyboard name) goes in [KobitoKey_left.conf](config/boards/shields/KobitoKey/KobitoKey_left.conf); `KobitoKey_right.conf` only has sensor/pointing basics. Shared defaults (`ZMK_SPLIT`, `ZMK_POINTING`, `SPI`) are in `Kconfig.defconfig`.

## Keymap editor ([tools/keymap-editor/](tools/keymap-editor/))

Local GUI editor (Vite + React + TS, `npm run dev`). A Vite middleware (`server/configApi.ts`) reads/writes the four files listed in `src/model/files.ts` and stores presets in `tools/keymap-editor/presets/`. The keymap is fully regenerated from the model (`src/parser/keymap.ts`); the overlays/conf are patched in place (`src/parser/overlay.ts`), so the regexes there depend on node names such as `tb_left`, `sensor_rotation_left`, `&tb_right_listener`, `zip_temp_layer`. If you rename those nodes or change the keymap formatting, run `npm test` there: the tests assert that an unmodified load→save round-trips byte-for-byte.

Two ways to get changes onto the keyboard:
- **キーボードで試す** (`src/studio/`): sends layer bindings live over USB serial via the ZMK Studio RPC (`@zmkfirmware/zmk-studio-ts-client`), RAM only — it never calls `saveChanges`, so a reset reverts to the flashed firmware. Keycodes are encoded with `src/model/zmkCodes.ts`, generated from ZMK's `keys.h` by `scripts/gen-zmk-codes.mjs` (regenerate when upgrading ZMK). Requires `CONFIG_ZMK_STUDIO` and the `studio-rpc-usb-uart` snippet on the left half.
- **書き込み** (`server/flash.ts`): when the user clicks it, commits only the four config files, pushes the current branch to `origin` (refuses on main/master or if origin is upstream), waits for the Actions run via `gh`, downloads the `.uf2` and copies it to the XIAO UF2 drive. Clicking the button is the user's explicit request to commit and push.

## Keymap ([config/KobitoKey.keymap](config/KobitoKey.keymap))

Layers: 0 QWERTY, 1 NUMBER & arrows (`&lt 1 ENTER`), 2 FUNCTION & Bluetooth (`&lt 2 SPACE`), 3 MOUSE (auto-activated by the right trackball; `&to 0` exits). Combos: ESC (0+1), TAB (10+11), LANG2/eisu (12+13), LANG1/kana (16+17). The README shows layer images for these four layers; keep them consistent conceptually if layers change.
