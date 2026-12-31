# LIPLINE native production prototype — recorded-wave comparison

The existing browser game and separate /next/ production preview remain the live playable versions. This folder is the first native-engine bridge, not a finished Unity game.

## Physical data and parity
The portable C# reader consumes the exact existing CFD2 archive and motion, appearance and normal companions; it does not replace the wave with a single heightfield. It retains distinct bottom contact and overhead roof intersections, full triangle topology, actual flow/pressure, and Froude scaling. The native playback shader uses approximate thickness-driven transmission, measured aeration and fixed metric ripple coordinates. The exact browser golden ride is a **reference replay**, not scripted native gameplay.

Generate and test with:
```sh
node native/export-reference.cjs
dotnet run --project native/Tests/NativeTests.csproj -- wave-assets/cfd/aframe-multi native/Generated/contact-fixtures.json
```
The C# core uses System.IO.Compression and a supplied manifest parser so it is independent of Unity. Verify the 90Hz golden trajectory plus deterministic independent queries across the recording before porting the controller.

## Unity 6 Universal Render Pipeline visual preview
1. Create a separate Unity 6 URP project. In this repository run `node native/prepare-unity.cjs /path/to/UnityProject [path/to/lipline-hero-v1.glb]`. It copies the actual wave and trace into local StreamingAssets and the preview source/shader into Assets/Lipline.
2. Open the project and select Tools > LIPLINE > Create Recorded-Wave Preview. Press Play. R restarts if legacy input is enabled. No existing scene is overwritten.
3. For the optional GLB hero: install Unity glTFast, import the supplied asset, add its prefab to the scene, assign Hero on RecordedWavePreview and an Animator with the exported Invert_Pose_Local_1s clip. This animation is local to the board; global board orientation is controlled by the measured trace.

The standard GLB was exported from the CC0-derived production-slice model with two skins, 50 joints, board/fins and the local invert animation. It passed the standard glTF validator without errors and was independently imported and animated; that is not evidence of Unity mobile import.

**Verification boundary:** Unity is not installed on the available Mac, so the Unity-specific adapter and shader have not been compiled in Unity. The standalone decoder test was compiled and executed under .NET 8.0.428 on the Mac; it compares recorded geometry and contact/flow queries against the actual browser implementation. This preview is desktop/editor-oriented; an actual native iPhone build needs StreamingAssets access, memory profiling, shared contact and board controller port, camera/wipeout parity, actual touch inputs and full playtest before it is described as playable.
