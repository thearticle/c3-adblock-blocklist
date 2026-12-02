# C3 AdBlock blocklist

[Central blocklist feed](https://raw.githubusercontent.com/thearticle/c3-adblock-blocklist/main/blocklist.bin) · [Web flasher](https://thearticle.github.io/c3-adblock-blocklist/flasher/)

The web flasher uses the USB companion configured on this PC.

The current Android-first ESP32-C3 feed contains **199,889 sorted 40-bit FNV-1a entries** (999,445 bytes). It combines the Android games baseline, ABPindo DNS rules, selected ad and tracker endpoints, and HaGeZi Pro Mini, Pop-Up Ads, and Gambling Mini. The build was checked against 46 protected and compatibility-held hostnames.

[Readable domain source](docs/blocklist/android-first-domains.txt) and [build manifest](docs/blocklist/android-first-manifest.json). The previous production feed is preserved in the [backup tag](https://github.com/thearticle/c3-adblock-blocklist/tree/backup-before-android-first-2026-12-02).

The following sections describe earlier revisions.

To publish a revision, replace blocklist.bin on main with a validated C3 AdBlock binary. Keep it within the flash budget. C3 AdBlock can poll the same URL on its configured interval.

Sources:
- https://github.com/hagezi/dns-blocklists
- https://github.com/AdguardTeam/AdGuardSDNSFilter
- https://github.com/StevenBlack/hosts
- https://github.com/easylist/easylist

[Blocklist editor](https://thearticle.github.io/c3-adblock-blocklist/blocklist/) — check domains and stage additions, removals, or replacements. Publishing uses a fine-grained GitHub token with Contents read and write for this repository. The editor commits the binary and the named edits together on main.

## Indonesia and tracker coverage

This update adds three domains from the
[ABPindo DNS domain feed](https://github.com/ABPindo/indonesianadblockrules)
plus three specific analytics or tracking hosts identified in DNS testing.
Six redundant child hashes were removed to stay within the stock firmware limit of 1,250,010 bytes. Their retained parent rules still cover them.
The exact additions are listed in [the domain file](docs/blocklist/refreshed-domains.txt).
The reviewed mobile ad network and Spotify measurement hosts were already
covered. This update did not add rules for Threads.

## Social app DNS coverage

Added three dedicated TikTok ad hostnames and one YouTube analytics hostname
from [HaGeZi Ultimate](https://github.com/hagezi/dns-blocklists). Four existing
child hashes were redundant with retained parent rules and were removed to
keep the feed at the same size. Shared feed, playback, and sign-in hosts were
excluded from the additions.
## Merged production blocklist

The November 2026 merge adds 27 requested hosts, 547 domains from the
[Indonesia-focused judol list](https://github.com/arfshl/anti-gambling-domains),
and 173 domains from [HaGeZi Pop-Up Ads](https://github.com/hagezi/dns-blocklists).
The 747 replaced child hashes still match retained parent rules. The feed
remains at 250,002 entries and 1,250,010 bytes. The readable additions are
included in [refreshed-domains.txt](docs/blocklist/refreshed-domains.txt).

## Restored mobile ad CDN coverage (December 1, 2026)

Restored four ad CDN aliases present in the original packaged image: AppLovin, AppLovin resources, Vungle, and Google’s s0-2mdn alias. Four redundant child hashes were replaced; their retained parent rules preserve coverage. The list remains 250,002 entries.

## Mobile ads expansion (December 2, 2026)

Reviewed 69 supplied domains and current AdGuard/HaGeZi DNS sources. Coverage verified for 404 reviewed ad-network and supplied hosts, including AppLovin, Unity Ads, Liftoff/Vungle, InMobi, ironSource, Mintegral, Pangle and other mediation networks. Most were already parent-covered. Added 12 missing rules while replacing 12 redundant child hashes; retained parents preserve their coverage. The binary remains 250,002 entries / 1,250,010 bytes. Fifteen supplied shared-service or unrelated domains were held for review; existing rules were not removed. This is domain coverage validation, not captured Tetris/Tuya traffic or proof of in-app ad removal. Report: docs/blocklist/mobile-ads-expansion-2026-12-02.json.

## Supplied domains follow-up (December 2, 2026)

The earlier explicit hostname lists and all 15 held entries from the mobile
ads review are covered in this revision. Of the 79 names checked, 67 already
matched the feed and 12 required new hashes. The 12 retired child hashes
remain covered by parent rules. The feed is still 250,002 entries and
1,250,010 bytes. See [the exact changes](docs/blocklist/supplied-domains-2026-12-02.json).

This revision includes shared endpoints for Facebook, Instagram, video
playback, consent and support widgets. Use the device Whitelist to restore
access if an app or site feature you use stops working.
