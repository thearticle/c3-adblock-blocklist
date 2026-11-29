# C3 AdBlock blocklist

The stable download is https://raw.githubusercontent.com/thearticle/c3-adblock-blocklist/main/blocklist.bin

This ESP32-C3 image contains 250,002 sorted 40-bit FNV-1a entries (1,250,010 bytes). It combines the existing baseline with corroborated entries from HaGeZi, AdGuard DNS Filter, StevenBlack, and EasyList, plus two public tracker additions. Device-specific custom rules are managed separately on the device.

To publish a revision, replace blocklist.bin on main with a validated C3 AdBlock binary. Keep it within the flash budget. C3 AdBlock can poll the same URL on its configured interval.

Sources:
- https://github.com/hagezi/dns-blocklists
- https://github.com/AdguardTeam/AdGuardSDNSFilter
- https://github.com/StevenBlack/hosts
- https://github.com/easylist/easylist

[Blocklist editor](https://thearticle.github.io/c3-adblock-blocklist/blocklist/) — check domains and stage additions, removals, or replacements. Publishing uses a fine-grained GitHub token with Contents read and write for this repository. The editor commits the binary and the named edits together on main.

## Indonesia-first pilot

The pilot preserves the production baseline and adds three domains from the
[ABPindo DNS domain feed](https://github.com/ABPindo/indonesianadblockrules).
The reviewed AdGuard DNS candidates for mobile ad networks and Spotify ad
measurement were already covered by the baseline. The pilot adds no Threads rules.

The binary has 250,005 sorted 40-bit entries and is 1,250,025 bytes. Compare
on one Android phone before switching the family feed. Check Indonesian
websites and apps, Play Store and Google sign-in, Spotify playback, and
the Threads feed. Use the blocklist upload on a test ESP32 or select the
pilot raw URL as a custom update source.
