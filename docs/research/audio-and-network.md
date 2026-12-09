# Audio devices and VPN connections

Date: 2026-12-09. Read from `glzr-io/zebar` `main`; v3.3.1 (2026-03-16) was the latest release. Paths below are in that repo.

Question: can the pack switch the default audio device, and how does a VPN connection look to the network provider?

## Switching the default audio device

`packages/desktop/src/providers/audio/audio_provider.rs`, `packages/client-api` (`AudioOutput` in the npm package's `index.d.ts`)

- The audio provider offers two functions, `setVolume` and `setMute`, each with an optional `deviceId`. Nothing sets the default playback or recording device.
- Each device reports `isDefaultPlayback` and `isDefaultRecording`, and the output has `defaultPlaybackDevice` and `defaultRecordingDevice`, so the pack can show which device is the default but can't change it.
- Windows has no documented API for it. Tools such as EarTrumpet and SoundSwitch use the undocumented `IPolicyConfig` COM interface. From a widget, the only route would be a `powershell` shell rule that compiles a small C# wrapper with `Add-Type` on every call, which takes a second or two, with the device ID as the only variable part of the rule.

## VPN connections

`packages/desktop/src/providers/network/network_provider.rs`, `wifi_hotspot.rs`

- `defaultInterface` comes from `netdev::get_default_interface()`, and its `type` is netdev's mapping of the Windows interface type.
- `defaultGateway`, which holds the Wi-Fi name and signal strength, is only filled when the default interface has a gateway. A VPN adapter that becomes the default interface usually has none, so the Wi-Fi name disappears while it's connected.
- Interface types used for VPNs: WireGuard and Wintun (Tailscale) adapters register as `IF_TYPE_PROP_VIRTUAL`, which arrives as `proprietary_virtual`, the VPN built into Windows as `ppp`, and some tunnels as `tunnel`. OpenVPN's TAP adapter reports as `ethernet`. The WireGuard and Wintun types are not yet confirmed on a machine with either installed.

## Open questions

- Whether Zebar would take an audio function that sets the default device.
- What a WireGuard connection actually reports, from a machine that has one.
