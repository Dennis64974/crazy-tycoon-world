# Crazy Tycoon World
## Graphics menu and optimization architecture
Engineering proposal • 15 December 2026 • Web release first

**Decision** — Keep the current Three.js renderer. Give players a target frame rate, a suggested preset and a clear account of what changed. Keep readability, camera comfort and color preferences separate from quality. Prioritize reliable frame pacing on phones, readable towers at distance and crisp first-person movement.

### Target profiles

| Profile | Design target | Starting point | Validation scene |
|---|---|---|---|
| Desktop browser, discrete GPU | 1080p at 60 FPS, 16.67 ms | High | Dense factory and rotating skyline |
| Integrated GPU or laptop | 900p at 60 FPS, 16.67 ms | Medium | Crowded plaza and glass towers |
| Steam Deck or similar handheld browser | 1280×800 at 40 FPS on compatible cadence, otherwise 30 | Handheld | Ten-minute sustained play and battery mode |
| Phone browser | Up to 1280×720 scene pixels, 30 FPS, 33.33 ms | Low with adaptive resolution | Portrait and landscape, touch, heat soak |
| Fast desktop | 1080p at 120 FPS, 8.33 ms | Medium then tune | Parkour and busy Basement rounds |

These are acceptance targets, not measured results. Windows, Linux and handheld browsers share the web path. Validate Chromium, Firefox and Safari on real hardware. Treat native Windows and console ports as separate projects with platform certification, SDK and rendering requirements.

### Current renderer audit

The game is a stylized multiplayer factory tycoon with instanced towers, procedural materials, animated characters and several arcade modes. The installed Three.js version is 0.170.0. The main canvas uses forward WebGL rendering, a directional sun and AgX tone mapping. The normal pipeline runs world color → optional GTAO → first-person overlay → bloom → output transform → grade and sharpen. HTML overlays draw separately. Purr Tycoon and other DOM panels need their own accessible palette.

- **Existing settings** live under ct3_settings. In public/client.js, GFX_PRESETS, GFX_MAX, gfx, applyQuality, applyDyn, syncSize, trackPerf and warmShaders are the integration points. Keep old presets and saved values readable.
- **Pass mismatch** — the qualityLevel zero branch draws the scene and view model directly. Composer MSAA, grade, sharpening, bloom and GTAO cannot be assumed active there. Derive the pass list from effective settings and offer a minimal output path for accessibility.
- **Distance mismatch** — the current client clamps requests to 3–16 chunks. server.js farView accepts 4–24 and the map has its own subscription. Display the negotiated radius, deduplicate changes and leave server authority intact.
- **Timing mismatch** — the existing cap returns early from the animation loop, and adaptive quality compares against at most 60 FPS. Separate render pacing from input, reconciliation, audio and networking before offering new caps.
- **Warm-up** — the current queue starts about 1.2 s after player state arrives and submits synchronous compile work in nominal 4 ms batches. A single call can exceed that slice. The source records failures with compileAsync on some materials.

### How to read the catalog

**Existing** means a current control or path, with proposed refinements explicitly identified. **Web** means a proposed browser feature. **System** means read-only status or a user action outside the game. **Native** means a separate platform integration. Hide unavailable rows by default. A compatibility view can explain why a requested mode is missing.

Cost is the predicted primary limit when increasing quality at fixed scene and output size. Low is under 5% of baseline frame time, Medium 5–15%, High 15–40%, Extreme over 40% or severe paging risk. At 16.67 ms the boundaries are 0.83, 2.50 and 6.67 ms. These are planning bands for an isolated change, never additive guarantees. VRAM-bound rows describe residency risk under pressure. System rows have negligible direct shader cost. Cap rows describe pacing and worst-case workload, separate from deliberate waits.

### A · Display and output

| Setting | Path | Options | Main cost | Renderer behavior | Player tooltip |
|---|---|---|---|---|---|
| Window mode | Web | Windowed, browser fullscreen. Native adds borderless windowed and fullscreen exclusive | GPU-bound · Low | Request fullscreen on a user gesture. Recompute viewport and render targets on change or denial. Only native owns swap-chain transitions. | Fill the screen or play in a window. |
| Monitor | System | Current display, native display list | GPU-bound · Low | Follow browser window movement and pixel ratio changes. On native, re-enumerate outputs, refresh modes and HDR capabilities on hotplug. | Move the game window to your preferred screen. |
| Display resolution | Web | Auto, 720p, 900p, 1080p, 1440p, 2160p, supported native modes | GPU-bound · High | Use these as aspect-preserving output pixel ceilings on web. Native selects a valid display mode. Resize color and depth attachments together. Keep HTML at screen resolution. | Choose how much detail the game draws. Lower values can run faster. |
| Aspect ratio lock | Web | Auto, 16∶9, 16∶10, 21∶9, 4∶3 | GPU-bound · Low | Fit a centered scene rectangle. Clear bars and map pointer, touch, tower picking and HUD safe areas to that same rectangle. | Keep the picture in a chosen shape without stretching it. |
| Refresh rate | System | Browser managed, native supported Hz including 60, 90, 120, 144, 165, 240 | GPU-bound · Low | Show an observed animation callback cadence separately from true panel Hz. Native validates the resolution and refresh pair before switching. | Higher rates can make movement smoother on supported screens. |
| Gameplay FPS cap | Existing | Display paced, 30, 40, 45, 60, 90, 120, 144, 165, 240, custom 20–240 | GPU-bound · Low | Extend the existing cap with an absolute deadline accumulator. Skip draws, never simulation updates. Show achievable cadence for non-divisors. | Limit frames to save power and reduce heat. |
| Menu FPS cap | Web | Inherit, 20, 30, 40, 60 | GPU-bound · Low | Throttle the 3D backdrop in passive menus. Keep UI input responsive and use gameplay cadence for live previews and unpaused arcade scenes. | Use less power while browsing menus. |
| Background FPS cap | Web | Pause drawing, 5, 10, 15, 30 | CPU-bound · Low | On visibility loss stop GPU work by default. Treat caps as ceilings only. Reset timing and fetch authoritative state on return. | Save battery when the game is out of sight. |
| V-Sync | System | Browser managed. Native Off, On, Adaptive where available | GPU-bound · Low | Web presentation follows the compositor. Native chooses present interval and allowed tearing flags. Exclude waiting from GPU cost. | Match screen updates to reduce tearing. |
| Variable refresh | System | G-Sync or FreeSync via system, native Auto or Off when controllable | GPU-bound · Low | Never infer VRR from FPS. On confirmed native VRR offer a cap 3 FPS below the upper limit and respect low-rate behavior. | A compatible display can smooth out changing frame rates. |
| HDR output | Native | Off, Auto, HDR10, scRGB where supported | GPU-bound · Medium | Require a verified HDR output path, high precision scene color, correct color space and presentation metadata. Browser baseline stays SDR. | Show brighter highlights on a compatible HDR display. |
| HDR peak brightness | Native | Panel default or 400–4000 nits, 50-nit steps | GPU-bound · Low | Use a clipping pattern and set the tone curve shoulder to the validated display limit. Bound by reported capabilities. | Adjust until the brightest symbol is barely visible. |
| HDR paper white | Native | 80–400 nits, default 160, 10-nit steps | GPU-bound · Low | Map reference white for menus in a separate linear UI composite below peak. Store per output. | Set a comfortable brightness for menus and text. |
| Tone mapping | Existing | AgX currently fixed. Propose AgX, neutral, filmic | GPU-bound · Low | Select one scene-to-display transform before final encoding. Rebuild the output variant and preserve the UI white point. | Choose how bright skies and neon lights keep their detail. |
| Color vision mode | Web | Off, Protanopia, Deuteranopia, Tritanopia | GPU-bound · Low | Use tested corrective color remapping in the display-linear pass. Pair with DOM palette tokens, icons and patterns for rarity, progress, danger and team markers. | Make important colors easier to tell apart. |
| Color assistance strength | Web | 0–100% in 5% steps | GPU-bound · Low | Interpolate original and corrected colors before encoding. Keep text contrast and symbols independent of intensity. | Choose how strongly colors change. |

### B · Upscaling, frame generation and anti-aliasing

| Setting | Path | Options | Main cost | Renderer behavior | Player tooltip |
|---|---|---|---|---|---|
| Reconstruction method | Web | Native, spatial upscale. Native ports may add DLSS SR, FSR, XeSS or a TSR equivalent | GPU-bound · High | Browser starts with a spatial filter sampling scene color. Temporal paths require jitter, depth, motion vectors, exposure, disocclusion handling and history resets. TSR needs a compatible engine implementation. | Choose how the game rebuilds a sharper picture from fewer pixels. |
| Reconstruction quality | Web | Ultra Performance, Performance, Balanced, Quality, Ultra Quality, Native AA or DLAA | GPU-bound · High | Proposed spatial linear scales are 33%, 50%, 59%, 67%, 77%, 100%. Vendor modes use SDK-reported sizes and availability. DLAA requires supported DLSS integration. Hide scaling controls at fixed native AA. | Higher quality keeps fine details clearer but draws more pixels. |
| Render scale | Existing | 50–150%, 5% steps, Auto | GPU-bound · High | Set linear scene size relative to capped output. Show actual dimensions and pixel count. Supersampling needs a downsample pass. A 150% scale shades 2.25 times as many pixels. | Lower the scene resolution while keeping menus sharp. |
| Pixel density ceiling | Existing | 1, 1.25, 1.5, 2, 2.5, 3, 4 or Auto | VRAM-bound · High | Cap physical pixels per CSS pixel before allocating scene attachments. Preserve logical input dimensions. Check maximum renderbuffer and texture dimensions. | Stop very sharp screens from overworking the game. |
| Dynamic resolution | Existing | Off, On, Auto | GPU-bound · Medium | Replace raw FPS triggers with the GPU-aware controller below. Move only internal scene targets. Freeze during capture or camera cuts. | Automatically adjust picture detail during busy scenes. |
| Target FPS | Web | 30, 40, 45, 60, 90, 120, 144, custom | GPU-bound · Medium | Drive the controller from base rendered FPS before interpolation. Clamp against measured presentation cadence and gameplay cap. | Choose the smoothness the game should aim for. |
| Minimum scale | Web | 33–100% of output, default 60% | GPU-bound · Medium | Lower bound for adaptive input dimensions. Enforce minimum ≤ maximum and reconstructors’ legal input sizes. Avoid double scaling. | Keep the image from getting too blurry. |
| Maximum scale | Web | 50–100% of output, default 100% | VRAM-bound · High | Bound the largest adaptive allocation and reserve its memory before enabling the controller. Show the effective cap after hardware limits. | Limit how much detail the game can restore. |
| Frame generation | Native | Off, DLSS FG, FSR FG, supported 2× mode | GPU-bound · High | Integrate provider-specific present scheduling, optical flow or motion inputs, depth and separate HUD composition. Require stable base FPS, recommended ≥60. Disable on unsupported combinations and in latency-first mode. | Adds in-between frames for smoother motion. Controls still respond at the original frame rate. |
| Latency reduction | Native | Off, Auto, NVIDIA Reflex, AMD Anti-Lag 2 | CPU-bound · Low | Use the supported provider at simulation, input and submission boundaries. Limit queued work. Enable required dependencies for frame generation. Never stack providers. | Reduce the delay between your input and what you see. |
| Anti-aliasing | Existing | Off, MSAA 2× or 4× or 8×. Propose FXAA, SMAA and later TAA | GPU-bound · High | MSAA uses multisample attachments and resolves. FXAA is a single edge filter, SMAA adds edge and weight buffers, TAA reprojects history. Only one primary AA path. Probe supported sample counts per format. | Smooth jagged edges on buildings and moving objects. |
| Sharpening | Existing | 0–120%, default 35% on High | GPU-bound · Low | Use a single contrast-limited filter after reconstruction. Disable duplicate SDK sharpening and fuse with grade where possible. | Bring out fine details. Lower this if edges look too bright. |

### C · Scalability and rendering quality

| Setting | Path | Options | Main cost | Renderer behavior | Player tooltip |
|---|---|---|---|---|---|
| Master quality | Existing | Auto, Low, Medium, High, Ultra, Extreme, Max, Custom | GPU-bound · Extreme | Resolve independent bundles, then enforce caps. Keep Extreme and Max as explicit advanced choices. Any changed quality field becomes Custom. | Set several graphics options together. Your comfort settings stay yours. |
| Handheld preset | Web | Steam Deck or Handheld, Battery Saver | GPU-bound · Medium | Limit output, post passes, shadows and prop distance. Prefer a clean 40 FPS cadence on 40, 80 or 120 Hz, or 30 on 60 Hz. Battery Saver uses the Low bundle. | Balance image quality, heat and battery life on a small screen. |
| Texture quality | Web | Low 512, Medium 1024, High 2048, Ultra 4096 maximum asset edge | VRAM-bound · High | Select prepared texture variants and mip chains. Budget 25%, 35%, 45%, 50% of usable memory respectively. Evict distant high mips first. Preserve legible signs and UI atlases. | Choose how detailed surfaces look up close. |
| Anisotropic filtering | Web | Off, 2×, 4×, 8×, 16× | GPU-bound · Medium | Replace the global maximum with sampler classes. Clamp to supported anisotropy. Reuse existing mips. Under texture pressure cap at 4× and lower residency separately. Taps cost bandwidth, not extra texture copies. | Keep roads and floors clear when seen at an angle. |
| Surface detail | Existing | 0–200% in 5% steps | GPU-bound · Low | Scale the detail shader contribution. Use a dedicated zero-detail variant to eliminate detail sampling. This slider alone does not free texture storage. | Adjust how strongly brick, wood and metal textures stand out. |
| Shadow profile | Existing | Off, Low, Medium, High, Ultra, Custom | GPU-bound · High | Group directional depth rendering, sampling filter, range and cadence. At Off release the shadow target and keep inexpensive painted grounding. | Choose how detailed shadows look. |
| Shadow resolution | Existing | 1024, 2048, 4096, 8192 advanced | VRAM-bound · High | Allocate one depth map per active cascade. A four-byte 4096² map uses 64 MiB, 8192² uses 256 MiB before auxiliary buffers. Gate by budget and driver limits. | Higher settings sharpen shadow outlines. |
| Shadow edges | Existing | Harder PCF, Soft PCF | GPU-bound · Medium | Choose the sun shadow filtering variant and retune bias for texel size. Warm both materials before switching. | Soften the edges of shadows. |
| Shadow updates | Existing | 20, 30, 60 per second | CPU-bound · Medium | Limit caster traversal and shadow submissions. Refresh immediately after teleports, time changes or major geometry edits. | Refresh moving shadows more often. |
| Contact shadows | Web | Off, Low, High | GPU-bound · Medium | Trace short rays through screen depth at half or full resolution. Fade near screen boundaries and skip distant objects. | Add small shadows where objects meet. |
| Shadow distance and cascades | Existing | 20–300 m half-width, 5 m steps. Proposed 1, 2 or 3 cascades | GPU-bound · High | Current sun uses one orthographic map. For cascades split the view logarithmically, snap to texels and blend borders. Cap total map memory across splits. | Keep shadows visible farther away. A shorter range gives sharper nearby shadows. |
| Ambient occlusion | Existing | Off, Low, High, Ultra | GPU-bound · High | Retain painted grounding. Add GTAO with 8, 16 or 32 samples and a denoise pass. Bypass its normals, depth and temporary targets when disabled. | Darken corners and gaps to give objects depth. |
| Occlusion resolution | Existing | Half, Full | GPU-bound · High | Size AO buffers relative to scene size, capped at output. Full uses roughly four times the half-size pixel count. Hide when AO is off. | Improve small shadows around fine objects. |
| Lighting quality | Web | Low, Medium, High, Ultra | GPU-bound · High | Keep the sun and hemisphere light. Budget 0, 2, 4 or 8 nearby additional dynamic lights. Batch distant emissive signs and use a stable light count per shader variant. | Make nearby lamps and glowing objects light more of the scene. |
| Global illumination | Web | Ambient baseline, baked probes, screen-space GI. Native adds software or hardware ray-traced GI | GPU-bound · Extreme | Use probes only in stable zones. Dynamic buildings need probe invalidation or fallback. SSGI traces depth and accumulates history. Native ray paths require scene acceleration, update budgets and denoising. | Choose how light bounces between surfaces. |
| Reflections | Web | Off, cubemaps, SSR, planar for selected surfaces. Native adds ray tracing | GPU-bound · Extreme | Cache probes by district. SSR samples scene color and depth with probe fallback. Limit planar views to one half-size render. Native rays use an acceleration structure and filtered history. | Control what appears in shiny glass, metal and water. |
| Volumetric fog | Web | Distance fog, Low, High | GPU-bound · High | Keep distance fog for streaming boundaries. Add bounded low-resolution density integration with 16 or 32 depth steps. Reproject only with stable motion data. | Make mist show depth and distance. |
| Volumetric lighting | Web | Off, Low, High | GPU-bound · High | Inject sunlight into the fog grid and sample shadows every fourth or second step. Require volumetric fog and avoid duplicate full-screen rays. | Show beams of light through mist. |
| Clouds | Existing | Off, On | GPU-bound · Low | Toggle the existing sky cloud layer. Skip its updates while hidden or underground. | Show drifting clouds outdoors. |
| Particle density | Web | 25%, 50%, 75%, 100% | CPU-bound · Medium | Scale cosmetic emitter counts, pool instances and cap transparent overdraw. Preserve all gameplay cues and interaction timing. | Reduce sparks and decorative effects in crowded areas. |
| Translucency | Web | Low, Medium, High | GPU-bound · High | Limit layered particles and glass effects. Use half-size buffers for soft effects and restrict refraction copies. Keep tower outlines, windows and interaction markers readable. | Choose how detailed transparent effects look. |
| Geometry quality | Web | Low, Medium, High, Ultra | GPU-bound · Medium | Select mesh variants by projected error. Share repeated geometry and instance tower elements. Collision and interaction volumes remain unchanged. | Make curved shapes and building details smoother. |
| LOD distance | Web | 50–200% in 10% steps | CPU-bound · Medium | Separate machine and tower-shell thresholds from view distance. Use hysteresis, cheap full-height silhouettes and per-frame rebuild budgets. | Keep detailed models visible from farther away. |
| World draw distance | Existing | 50–500% requested, show effective meters and chunk radius | CPU-bound · High | Adjust fog, culling and streamed chunks together. Negotiate a bounded radius with the server. Use a separate World Map policy with distant shells. | See more of the city at once. Longer distances can slow busy areas. |
| Prop distance | Existing | 50–300% of 45 m | CPU-bound · Medium | Scale near street-prop batches and apply a hard instance budget. Interactive objects keep their required visibility range. | Choose how far away small street details appear. |
| Foliage and grass | Web | Off, 25%, 50%, 100% | GPU-bound · Medium | Thin deterministic instanced vegetation, fade distant blades and limit alpha-tested shadow casters. Preserve harvestable objects. | Reduce decorative plants and grass. |
| Ambient life | Existing | Off, On | CPU-bound · Low | Gate decorative actor updates and batches independently from server-owned entities. | Show townsfolk, birds and small background activity. |
| Shader quality | Web | Low, Medium, High | GPU-bound · High | Select a bounded set of material variants for roughness, normal detail and light response. Keep distinct game colors in all tiers. | Choose how surfaces react to light. |
| Mesh streaming and virtualized geometry | Web | Instanced shells, streamed mesh LODs. Nanite unavailable | CPU-bound · High | Use chunk-local mesh caches and bounded uploads. Nanite is outside this Three.js pipeline. Do not expose a placeholder switch. | Load more building detail as you get closer. |

### D · Camera, post-processing and comfort

| Setting | Path | Options | Main cost | Renderer behavior | Player tooltip |
|---|---|---|---|---|---|
| Field of view | Existing | 62–102° vertical, 1° steps. Show horizontal equivalent | GPU-bound · Medium | Migrate the current −10° to +30° offset around the 72° base. Horizontal = 2 atan(tan(vertical/2) × viewport aspect). Convert degrees to radians for math. Leave map and scripted cameras unchanged. | See more to the sides or make objects appear closer. |
| Camera motion | Existing | Off, On. Propose separate bob, lean and sprint FOV toggles | CPU-bound · Low | Gate visual camera offsets independently of movement state. Apply after the base FOV and avoid forced bob during movement. | Turn off head movement or view changes when sprinting. |
| Screen shake | Web | 0–100%, 5% steps | CPU-bound · Low | Multiply all cosmetic impulse translations, rotations and zoom kicks by one scalar. Zero bypasses impulses across modes. Preserve visual signals through static indicators. | Reduce or stop camera shaking. |
| Motion blur | Web | Off, Camera only, Per-object | GPU-bound · High | Reconstruct camera motion using depth and the prior view matrix. Per-object adds velocity buffers, previous instance transforms and a tile reduction. Exclude UI and clear on camera cuts. | Add streaks to fast movement. Turn off for a clearer view. |
| Blur strength | Web | 0–100%, default 0 | GPU-bound · Medium | Scale exposure time and clamp blur radius. Bound sample count by velocity and skip the pass entirely at zero. | Choose how much movement blurs the image. |
| Depth of field | Web | Off, Photo only, Cinematic | GPU-bound · High | Compute circle of confusion from depth then blur near and far layers at half size. Disable during play, map use and interaction. | Soften distant scenery in photos and cutscenes. |
| Chromatic aberration | Web | Off, 1–100%, default Off | GPU-bound · Low | Offset red and blue samples radially in the final pass, up to one output pixel. Exclude UI. | Add a slight colored fringe at the picture edges. |
| Film grain | Web | Off, 1–100%, default Off | GPU-bound · Low | Sample tiled blue noise after reconstruction with bounded amplitude. Freeze the noise seed in comparisons. | Add a fine film texture to the scene. |
| Lens flare | Web | Off, Low, High | GPU-bound · Medium | Use depth-tested sun visibility and bounded additive sprites. Smooth visibility without synchronous pixel reads. | Show soft light streaks near bright sources. |
| Bloom | Existing | Off, 0.05–1.50, standard 0.42 | GPU-bound · Medium | Use the existing bright-pass pyramid before tone mapping. Stop the pass and free idle mip targets at zero. | Make neon signs and bright lights glow. |
| Vignette | Web | Off, 0–100%, independent of grade | GPU-bound · Low | Expose the radial darkening uniform currently bundled with color grading. Scale from 0 to 0.30 and leave menus untouched. | Darken the corners of the picture. |
| Brightness | Existing | 60–160%, 1% steps | GPU-bound · Low | Multiply the current 1.12 exposure before AgX. Keep SDR exposure separate from HDR paper white. | Lighten or darken the game world. |
| Color grade | Existing | Off, Soft, Normal, Vivid | GPU-bound · Low | Set saturation and contrast in the final pass. Move vignette to its own saved field while preserving migrated appearance. | Choose softer or richer colors. |
| Reduced motion | Web | Follow system, On, Off | CPU-bound · Low | Override shake, bob, blur, rolling transitions and animated previews. Preserve each saved value for restoration. Snap map focus without camera travel. | Keep the camera steady and menus calm. |

### Menu flow and interaction

Start on **Quick setup** with Recommended, Handheld, current preset, target FPS, last benchmark, frame time and estimated memory. Open **Display**, **Resolution & AA**, **World**, **Effects**, **Comfort** or **Diagnostics** for individual controls. Search matches feature names, tooltips and abbreviations such as AO. Each control exposes current and pending values, a cost label, a reset action and a one-line explanation. The readout shows scene pixels → output pixels, requested → effective values, and the reason for any limit.

Desktop uses a category rail, a scrolling control list and a preview with budget readouts. On phones, use a single column, 44 CSS px touch targets, a sticky Apply bar above safe-area insets and a full-screen comparison sheet. Support arrow keys, controller focus, visible selection, screen-reader value announcements, and text at 200%. Never rely on red or green alone. Keep Back, Restore defaults and a readable fallback accessible even if WebGL is lost.

1. Open a draft copied from saved preferences. Never apply a preset to binding, sound, display choice, accessibility or personal Look values.
2. Preview safe uniform changes immediately. Show an explicit Apply badge for allocations, material variants and output changes. Coalesce rapid changes for 200 ms and resize once on release.
3. Apply as one transaction. On a risky display change show **Keep changes** for 15 seconds. Revert on timeout, Escape, loss of output or failed validation. Keep a last-known-good record until confirmation.
4. Cancel restores the original resources, camera, visibility and settings. Offer per-row and per-section reset. Default to session-only values when storage is blocked.
5. Show plain-language recommendations with the affected setting and reason. Example — “Shadows took 4.2 ms in the plaza. Try 2048 instead of 4096.” Only show a pass cost if it was actually measured.

### Live comparison

Use the actual world behind the sheet with input captured by the menu. Preserve incoming multiplayer state. Snapshot a clean scene frame before edits at the current camera pose, then render only the candidate live. Composite a draggable divider with Original and Preview labels, hold-to-compare and a keyboard slider. Pause local decorative animation for matched comparisons. In a changing multiplayer scene, label the baseline as a snapshot. Re-capture after a camera jump, resize or aspect change.

Compare shadows in the plaza, aliasing on rails, glass on a tower, neon bloom at night and fog near the skyline. For motion-sensitive options use a seeded five-second loop with matched camera paths and warmed histories. For accessibility preview the same chart plus actual rarity, danger and upgrade markers in both HTML and WebGL. On small budgets use sequential A/B switching or a half-size reference. Release the reference on exit. Exclude preview and allocations from adaptive samples.

### Preset seeds

| Preset | Scale / DPR ceiling | Dynamic range | Shadow px / radius / Hz | AA / GTAO | View / props | Texture / AF | Bloom / particles |
|---|---|---|---|---|---|---|---|
| Low | 75% / 1 | 55–75% | Off | Off / Off | 75% / 55% | Low / 2× | Off / 25% |
| Handheld | 90% / 1 | 65–90% | 1024 / 35 m / 20 | FXAA / Off | 88% / 65% | Medium / 4× | 0.20 / 50% |
| Medium | 90% / 1.25 | 60–90% | 1024 / 45 m / 20 | 2× / Off | 88% / 78% | Medium / 4× | 0.42 / 50% |
| High | 100% / 1.5 | 65–100% | 2048 / 45 m / 30 | 4× / Off | 100% / 100% | High / 8× | 0.42 / 75% |
| Ultra | 100% / 2 | 75–100% | 4096 / 45 m / 30 | 4× / Low half | 135% / 122% | Ultra / 16× | 0.42 / 100% |
| Extreme | 125% / 2.5 | Fixed | 4096 / 90 m / 30 | 4× / High half | 160% / 155% | Ultra / 16× | 0.42 / 100% |
| Max | 150% / 4 | Fixed | 8192 / 150 m / 60 | 4× / High full | 200% / 200% | Ultra / 16× | 0.42 / 100% |

These are proposed seeds for new profiles. For existing users expand saved presets using the old arrays before migration. Auto starts with a conservative seed and runs the controller. Custom preserves overrides. Handheld falls back to Off if FXAA is unavailable. No preset silently enables interpolation, ray tracing, heavy cinematic filters or modifies comfort. Cap every seed to device limits.

### Runtime design

**SettingsRegistry** owns stable IDs, value types, allowed values, scope, default, dependency predicates, capability tests, cost and tooltip keys, invalidation flags and migration functions. Use a versioned graphics subrecord in ct3_settings. Preserve unrelated keys and the current SETTINGS.look and SETTINGS.gfx mappings. Clamp incoming numbers, validate enums and retain unknown saved keys for forward compatibility. Store per-device graphics locally. Put display calibration under a per-output key only where the platform supplies a reliable identifier.

**CapabilityProbe → Resolver → ChangePlan → Renderer → Telemetry** is a one-way update. The resolver expands presets, overlays user edits, applies feature dependencies and hardware bounds, then computes temporary adaptive overrides. It returns requested, effective and reason per field. Never overwrite the requested value when an extension disappears. Emit a single settings-changed event after a successful commit. Example record — shadow.mapSize, integer enum [0,1024,2048,4096,8192], device scope, needs shadow caster support, invalidates shadow target and shadow uniforms, rolls back on incomplete framebuffer.

- **Uniform changes** include exposure, sharpening, vignette and motion amplitude. Do not call full applyQuality for them.
- **Allocation changes** include render size, MSAA, shadow maps and AO. Check texture, viewport, renderbuffer and per-format sample limits before allocation. Allocate candidate attachments within the transient peak budget. If both sets cannot coexist, dispose optional resources first and rebuild the last safe configuration on failure. Commit between frames. On context loss retain the draft, re-probe on restoration and rebuild Low before restoring preferences.
- **Variant changes** include soft shadows, lighting classes, normal detail and AA technique. Compile a bounded set on demand. Use uniforms for continuous controls. Avoid per-material combinations for sliders.
- **World changes** update threshold tables, hysteresis and chunk subscriptions once after Apply. Respect server caps. At extreme map zoom draw tower silhouettes and use full-height selection bounds. Preserve nearest-hit picking, camera clipping, touch gestures and a readable marker. Avoid rebuilding every floor on the main thread.
- **Pass order** for the new graph is shadows → opaque scene and depth → AO and screen-space effects → transparency → optional velocity effects → reconstruction → bloom → output transform, color assist, grade and sharpening → display encoding → UI. Render first-person objects at a stable resolution with independent depth before final output. Separate velocity histories for portals and camera cuts. Disable redundant AA. Render HTML once. In native interpolation paths compose UI after interpolated scene frames.
- **Timing** uses a monotonic deadline with carried remainder. Choose the most restrictive applicable cap. On resume, drop stale timing history and reconcile world state. Never catch up by drawing a burst. Render fractional scales at even dimensions, preserve aspect and calculate FOV using the actual active viewport. A 72° vertical view at 16∶9 is about 104.5° horizontal.

### Adaptive controller

For a new profile compute output dimensions from CSS viewport × min(devicePixelRatio, density ceiling), fit to the selected output limit and aspect, then apply exactly one linear scale. With a temporal preset use the SDK's allowed interval. Reset history on cuts, changes to FOV or projection, mode switches and context restoration.

Use a 1-second window and a 90th-percentile GPU work budget of 90% × 1000 / target FPS. At 60 FPS the budget is 15 ms. If GPU time exceeds that for two consecutive windows, decrease scale by 5 percentage points. Below 75% of that budget for six windows, raise 5 points. Wait at least two seconds between changes. Hold during sleep, resize, compilation, benchmarks, menus and portal transitions. Avoid target churn with pooled size buckets and dispose stale buckets under pressure.

If CPU work dominates, first lower decorative actors, prop distance, then machine LOD, never input frequency or server updates. If GPU time is unavailable, run a reversible paired scale test on a stable replay and use frame-time improvement as evidence. When a 15-point drop gains under 5%, restore the original scale and mark the cause uncertain. Auto may lower one unlocked tier after ten seconds at the floor. Manual presets only adapt within the explicitly enabled scale range. Offer an undoable suggestion for other changes.

### Hardware and memory dashboard

The top strip shows base FPS and frame time, scene and output dimensions, active scale, CPU work, GPU work, and a segmented memory bar. Expand it for textures, geometry and instances, render targets, shadows, effects, transient allocations and reserve. Show current, proposed and peak during Apply. Update allocation totals on creation, resize, disposal and context restoration. Refresh the UI at 4 Hz and keep a 120-second local ring buffer. Never block rendering to read counters.

**Web memory policy** — WebGL does not expose a dependable physical VRAM total. Use an asset allocation ledger and label the denominator **Estimated game budget**. Start with a configurable soft ceiling of 256 MiB on phone, 512 MiB on integrated or handheld, 1024 MiB on desktop. Treat unknown hardware conservatively. These are tuning assumptions. Validate with real devices, lower after allocation failures and permit an explicit user budget. Never display a guessed card model, physical limit or system RAM as VRAM.

**Native memory policy** — where available, display OS local-memory budget and process usage beside dedicated capacity. Use the lower of the current OS budget and known physical capacity for a discrete GPU. On unified memory label the shared working budget and omit a dedicated-VRAM comparison. Account for other process allocations by reconciling measured usage with the ledger, never summing both. Compute usable budget as 85% of the smaller applicable ceiling. Preserve reserve for drivers and streaming.

- A texture costs the sum of each mip level's block-rounded width × height × bytes per block × faces × layers. An uncompressed full mip chain approaches 4/3 of the base size for square power-of-two assets. Track actual uploaded format and streaming level.
- Buffer cost is unique allocated bytes across vertex, index, instance and uniform buffers. Count shared geometry once. Targets cost width × height × bytes per pixel × samples per attachment, plus separately allocated resolve buffers, histories and temporary surfaces. Track peak overlapping lifetimes. Include other contexts such as avatar preview when live. Shadow distance does not itself change depth map bytes.
- **Example only** — one 1920×1080 RGBA16F color target with four samples uses 63.28 MiB. A single-sample resolve adds 15.82 MiB. Four-sample D24S8 adds 31.64 MiB for 110.74 MiB total before other passes. Two targets do not share storage unless explicitly aliased.
- **Warnings** — below 80% of usable budget show Normal, 80–100% show Tight, above 100% show Over budget. Use text and icons. If projected demand exceeds known physical VRAM, show “This exceeds your graphics memory. Lower textures or shadows.” If capacity is unknown say “Above the estimated budget. You may see pauses.” Never invent a physical warning on web. Suggest the biggest measured allocation saving first. Block impossible sizes or incomplete targets. On pressure, evict unused resources then trim optional textures, shadows, MSAA and render scale. Use hysteresis before restoring detail.

### Deterministic 60-second benchmark

Run a versioned local fixture with a fixed seed (0x435457), captured layout, fixed asset hashes and keyframed camera transforms. Use a private scene and synthetic actors. Never send game actions, modify saves or change live subscriptions. Let the player know if their online session remains active. Cache assets before scoring. Warm every route once, then wait three seconds for stable allocations. Offer a separate cold-start diagnostic to measure loading and initial shader stalls.

| Time | Route and controlled work | Primary signal |
|---|---|---|
| 0–10 s | Capital plaza, 48 scripted avatars crossing shop fronts | Main-thread animation, UI and draw calls |
| 10–20 s | Fly through a 50-floor factory with all lines active and fixed belt positions | Instances, culling, shadow submissions |
| 20–30 s | Rise from street to full 1,550-floor tower and rotate 180° | Tower LOD, glass, clipping and streaming |
| 30–40 s | Mine flythrough with a prerecorded burst of 500 cosmetic particles | Overdraw, particles and light changes |
| 40–50 s | Parkour skyline at dusk, two visible portals and neon signs | Offscreen targets, bloom and fill rate |
| 50–60 s | Busy Basement scene with 32 scripted actors and timed effects | Worst-case frame pacing and transparencies |

Drive transforms from absolute playback time against a precomputed 120 Hz state track with interpolation. Use identical cuts and world-space paths across resolutions. The 60-second interval starts after warm-up. Disable adaptive tiers, dynamic resolution, motion-driven camera randomness, game caps and frame generation for the baseline. Browser presentation pacing remains. Log actual viewport, refresh estimate, effective quality, fixture build, extension availability and thermal hints if available. Reject a run on visibility loss, context loss, resize or interruption. Count stalls inside the timed interval. Cancel restores the previous camera, controls and settings in a finally block.

**Measurements** — record high-resolution submission timestamps with frame IDs. For a 60 s window count completed render intervals within the window and retain the final partial interval for stall accounting. Average FPS = completed frames / 60. For low FPS metrics sort complete frame intervals from slowest to fastest. Take the mean duration of the slowest max(1, ceil(N × fraction)) intervals, then divide 1000 by that mean in ms. Use 0.01 and 0.001 for the two lows. Label 0.1% low as noisy when fewer than five samples contribute. Report P50, P95, P99 ms, frames over 33.3 and 50 ms, peak memory and per-segment results. These are app submission intervals in a browser. Report actual display timing separately only when known.

**Attribution** — instrument input, simulation, UI, chunk building, render submission and resource uploads with CPU marks. On WebGL2 use asynchronous EXT_disjoint_timer_query_webgl2 where available. Pair delayed results to frame IDs. Use a ring, poll only available results and discard disjoint samples. Avoid nested elapsed queries. Sample individual passes on separate diagnostic frames. Keep wall time, CPU work and GPU duration distinct since they overlap.

For each 500 ms bin, compare median CPU work C and GPU time G with median interval I. If sample coverage is under 70%, label Unknown. If both are below 75% of I and cadence matches a cap, label Display limited. Otherwise count GPU when G > 1.15 × C and G ≥ 0.75 × I, CPU for the reverse, Mixed when both are near the interval, and Unknown for unexplained waits. Report time shares over all 120 bins, including Mixed, Display and Unknown. Without valid GPU queries show “GPU timing unavailable” and suppress numeric CPU/GPU attribution. A paired resolution test can suggest a cause with a confidence label. Never invent percentages.

**Report layout** — show Average FPS, 1% low, 0.1% low, P99 frame time, CPU / GPU / Mixed / Display / Unknown percentages, memory peak, slowest scene, cap and confidence. Include an accessible time-series chart with a target line, six labeled spans and a table alternative. Export local JSON or CSV on request. No automatic upload of player identity, hardware strings, chat or world data.

### Auto-detect and validation

1. Probe hardware features. Read the requested target and power mode. Begin with the matching profile. Disallow settings that exceed hard limits or the projected peak budget. Respect pinned settings and accessibility choices.
2. Run the warm reference. If display limited, recommend the highest validated quality within the cap and state that higher FPS was not tested. If memory limited, reduce resident assets first. If CPU limited, test shorter prop range, lower cosmetic density and shorter update radius. If GPU limited, test AO, MSAA, shadows, portal resolution, bloom and scene scale in that order.
3. Replay the worst segment with one change at a time. Rank changes by milliseconds recovered divided by a configurable visual penalty from 1 to 5. Prefer lower-impact changes. Reject savings below the greater of 0.3 ms and 3% of baseline as noise. Stop after six probes or when the target is met. Respect the user's minimum scale. Offer a lower target if no feasible combination exists.
4. Validate the candidate with a second full 60-second pass. Require average ≥97% of target, 1% low ≥80%, P95 ≤1.15 times the target interval and peak within budget. Flag 0.1% low below half target for investigation. Compare like-for-like baselines. On thermally constrained devices repeat after ten minutes of play. Store the recommendation with renderer build and capability class. Recheck when either changes.
5. Show a diff and the measured tradeoff. Buttons are Apply, Keep current and Run again. Revert immediately on instability. A quick estimate can use the short probe alone but must remain labeled Unverified.

### Shader and pipeline preparation

**First launch and updates** — generate a manifest of actually used combinations from representative scenes and quality tiers. Keys include build, shader source hashes, defines, vertex layout, skinning, instancing, fog and shadow modes, attachment formats, sample count and render state. Keep common and per-mode manifests separate. Remove unused permutations at build time. Validate a small emergency material set first, then visible spawn, UI, tower glass, avatars, map shells and active post passes. Queue destination-specific work while approaching portals or opening a mode selector.

**WebGL path** — cache the versioned manifest and shader sources as ordinary assets. Linked programs belong to the active context. No app-portable persistent WebGL PSO binary cache or reliable browser driver-version signal is assumed. Rebuild after context restoration. Let the browser manage its own internal caches. On a new session run a small readiness probe and warm essential variants even if the manifest was seen before. Never skip preparation based on a stored “done” flag.

Use existing warmShaders as the fallback. Partition by representative material and render state, not every scene object. Where supported, submit batches and poll KHR_parallel_shader_compile completion asynchronously. Limit concurrent outstanding work to four groups initially. Gate Three.js compileAsync behind a validated material allowlist. Catch individual failures, fall back to the synchronous path during loads and keep the rest of the queue alive. Render representative offscreen draws to exercise actual passes, texture uploads, resolves and driver specialization. Keep warm-up resources referenced until first use and dispose staging buffers.

**Native PSO path** — on supported APIs, create a pipeline library or pipeline cache keyed by adapter, driver, API, game build and pipeline layout. Validate header, size and checksum, invalidate mismatches after driver changes, and recover from corruption by rebuilding. Build common PSOs on bounded worker threads, deduplicate by key, keep rendering tasks higher priority, persist atomically and bound disk use with an LRU policy. Never share driver binaries between incompatible devices. Keep fallback pipelines for unexpected variants.

**Scheduling and success criteria** — show weighted progress for essential work and let players defer optional batches. During play grant at most min(2 ms, 10% of the target interval) for submissions on frames with headroom. Pause optional jobs under pressure. A synchronous compile can overrun the budget. Record variant misses, cold and warm compilation time, first-use stalls, upload time and the worst frame per route. Target zero missed critical variants on the warmed benchmark and zero shader-attributed stalls above 50 ms in three repeated traversals. Treat residual misses as defects. Driver and asset stalls cannot be guaranteed away.

### Delivery plan and release gates

| Stage | Engineering scope | Gate |
|---|---|---|
| 1 · Correctness | Registry, migration, capability checks, pass graph, separate comfort preferences, Apply and Revert | Old saves reproduce effective settings. Low and Custom never show an enabled no-op. Context loss restores a usable menu. |
| 2 · Visibility | Allocation ledger, CPU marks, optional GPU timers, adaptive pacing, accessible comparison | Unknown memory and missing queries remain labeled. Preview resources release. Input and network updates survive a 20 FPS menu cap. |
| 3 · Performance | Replay fixture, per-scene report, Auto, handheld profile, warm-up manifest | Three repeated runs on stable hardware have median frame times within 5%. Recommendations pass a separate validation run. |
| 4 · Optional features | Texture variants, spatial AA, atmosphere, temporal research and native feasibility | Each addition ships only after visual A/B review, measured costs, fallback coverage and explicit device support. |

Test small portrait screens, landscape, ultrawide, high DPI, keyboard-only use, reduced motion, all three color modes, 30/60/120 FPS caps, a capped low-power GPU, software rendering, unavailable extensions, denied fullscreen, hotplug and storage errors. Verify the 1,550-floor tower stays selectable at all scene scales. Check texture and target counters after ten repeated preset swaps. Verify that a hidden game returns without a simulation burst. Record baseline and changed results alongside the exact build. No production graphics behavior changes as part of this specification.

### Technical references

- Browser memory policy and asynchronous profiling — [WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices), [GPU timers](https://developer.mozilla.org/en-US/docs/Web/API/EXT_disjoint_timer_query) and [parallel shader compilation](https://developer.mozilla.org/en-US/docs/Web/API/KHR_parallel_shader_compile).
- Display controls and pacing — [Fullscreen requests](https://developer.mozilla.org/en-US/docs/Web/API/Element/requestFullscreen) and [animation callbacks](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame).
- Native memory and cache integration — [DXGI memory budget](https://learn.microsoft.com/en-us/windows/win32/api/dxgi1_4/nf-dxgi1_4-idxgiadapter3-queryvideomemoryinfo) and [D3D12 pipeline libraries](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/nf-d3d12-id3d12device1-createpipelinelibrary).
- Optional reconstruction and latency providers — [NVIDIA DLSS](https://developer.nvidia.com/rtx/dlss), [AMD FSR](https://gpuopen.com/fidelityfx-super-resolution-3/), [AMD Anti-Lag 2](https://gpuopen.com/anti-lag-2/) and [Intel XeSS](https://github.com/intel/xess). Confirm the exact SDK version, license and compatibility matrix before committing to a native feature.
