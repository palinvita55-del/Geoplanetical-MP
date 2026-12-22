# Geoplanetical MULTIPLAYER

[Русский](../README.md) · **English** · [简体中文](README.zh-CN.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md)

**[Download for Windows x64](https://github.com/palinvita55-del/Geoplanetical-MP/releases/download/v1.0.0-rc.10/Geoplanetical-Coop-1.0.0-rc.10-win64.zip)** · [Release page](https://github.com/palinvita55-del/Geoplanetical-MP/releases/tag/v1.0.0-rc.10) · [Download all 9 screenshots](https://github.com/palinvita55-del/Geoplanetical-MP/releases/download/v1.0.0-rc.10/Geoplanetical-MULTIPLAYER-1.0.0-rc.10-screenshots.zip)

Run a country with friends, lead rival nations or follow the campaign on the globe. Players in the same country can share control of the ruling party or join different parties and negotiate in private channels.

| Mod version | Game version | Room size | Connection |
| --- | --- | --- | --- |
| **1.0.0-rc.10** · pre-release | Geoplanetical **1.2.8** · Steam build 27533061 | 2–8 seats including the host and spectators | LAN, Radmin VPN |

[Installation](#installation) · [Language](#interface-and-console-language) · [Updates](#updates) · [First game](#first-game) · [Features](#features) · [Saves](#saves) · [Troubleshooting](#troubleshooting)

![Two players have chosen Russia in the lobby. One plays the government and the other the Communist Party](screenshots/coop.png)

*One country, two parties. To share a party, choose the same **Country** and **Role and party**.*

*The screenshots show rc.7 in Russian. Since rc.9 the calendar always follows the slowest player. The separate slowdown switch has been removed.*

## What changed in rc.10

- The host sends each new day as soon as the simulation finishes calculating it. Each game acknowledges the day after applying the data, even while downloading a personal save.
- Climate layers retain their full precision. The host tracks the previous map for each connection, skips unchanged fields and sends only modified rows where possible.
- The mod splits large messages into 16 KiB chunks and adjusts the amount of data in flight as acknowledgements arrive. Game updates take priority over background copies, and short connection probes go to the front of the queue.
- The **Connection** tab shows the host the queue, data in flight and window size. These describe network transfers. Calendar speed also depends on simulation time and how quickly each player applies updates.

**Update everyone, including any dedicated server, to rc.10.** The protocol has changed. If you use rc.8 or rc.9, [update manually](#updates).

[Changelog](https://github.com/palinvita55-del/Geoplanetical-MP/releases/download/v1.0.0-rc.10/Geoplanetical-Coop-1.0.0-rc.10-Changes.md) · [Network test results](https://github.com/palinvita55-del/Geoplanetical-MP/releases/download/v1.0.0-rc.10/Geoplanetical-MP-rc.10-results.md)

## Installation

1. Install Geoplanetical **1.2.8** on every PC. Check that everyone has the same game build, mod version and set of enabled mods.
2. Open [Releases → v1.0.0-rc.10](https://github.com/palinvita55-del/Geoplanetical-MP/releases/tag/v1.0.0-rc.10), expand **Assets** and download **`Geoplanetical-Coop-1.0.0-rc.10-win64.zip`**. It includes the launcher and runtime. **Source code** and **source.zip** are for developers.
3. Close the game. Extract the **entire ZIP** into a separate folder such as `C:\Games\Geoplanetical MULTIPLAYER`. Keep `web`, `mod` and `runtime` alongside the EXE.
4. Run **`Geoplanetical-Coop.exe`**. Select **Multiplayer** in the main menu. Keep the launcher open until you quit the game.

The ZIP contains everything the mod needs. You can play without installing Rust or Node.js. The game's mod menu cannot grant network access, so the launcher starts your installed game and loads the network component in memory. It leaves Steam files in place and makes no copy of the game. You can toggle **Geoplanetical MULTIPLAYER** under **Mods**. Start the game through the launcher for multiplayer sessions.

> The mod used to be called Geoplanetical Coop. It keeps the name `Geoplanetical-Coop.exe` and the original mod ID so you can reuse your profile, window layout and campaign archive.

<details>
<summary>Launch from Steam or set the game path</summary>

In File Explorer, right-click the EXE and select **Copy as path**. Test the EXE directly, then close the game. If **Properties → General → Launch Options** in Steam is empty, paste the following line with your own path.

```text
"C:\Games\Geoplanetical MULTIPLAYER\Geoplanetical-Coop.exe" --steam-launch %command%
```

If you already have launch options, keep them and run the EXE directly. To restore normal startup, remove only the line you added.

If the launcher cannot find the game, open PowerShell in the mod folder and supply your actual Geoplanetical directory.

```powershell
.\Geoplanetical-Coop.exe --game "D:\Games\Geoplanetical"
```

</details>

## Interface and console language

**In the packaged rc.10 release**, open **Multiplayer → ⚙** (or **Мультиплеер → ⚙**), select **English**, **Français**, **Русский** or **Язык игры / Auto** and restart the game. Some labels remain in Russian. This guide uses the labels from the source build. In rc.10, **Open room** starts a session and **Backups** opens the archive.

**In a build from this branch**, open **Multiplayer → ⚙ → Language**. Choose **Русский**, **English**, **Deutsch** or **简体中文** (Simplified Chinese). You can also follow the game language automatically or use the partial French translation.

Each participant can switch the panel instantly without leaving the room. Player names, server names and chat messages stay as entered. New launcher messages use the selected language. Diagnostics from the game, Windows and third-party libraries may keep their original language.

The launcher saves your choice in `%LOCALAPPDATA%\Geoplanetical Coop\language.txt`. For a single launch, use `--lang ru`, `--lang en`, `--lang de` or `--lang zh` to set the language from the first console message. To check compatibility in English, run this in PowerShell.

```powershell
.\Geoplanetical-Coop.exe --lang en --compatibility
```

## Updates

**Update the packaged rc.10 build and earlier releases manually.** Older launchers may report a GitHub access error or HTTP 301. You can download the ZIP without signing in.

1. Back up your campaign and close the game. Agree on a mod version with everyone in the group.
2. Open [Releases](https://github.com/palinvita55-del/Geoplanetical-MP/releases) and download the **win64.zip** file for your game version.
3. Extract it into a separate folder and run `Geoplanetical-Coop.exe` from there. Update shortcuts and Steam launch options if necessary. Keep the old folder until you have checked your campaign.

On first launch, the launcher updates the standard mod descriptor in your profile. If you roll back and the old launcher asks for its `mod.json`, close the game, back up the current file and restore the old version's file from its `mod` folder to `%APPDATA%\Geoplanetical\mods\geoplanetical-coop`.

**Builds from `main`** can check public releases without signing in to GitHub or requesting saved Git credentials.

1. In the main menu, open **Multiplayer → ⚙ → Updates**.
2. Select **Stable and preview** for **rc** releases. **Stable** skips pre-releases.
3. Select **Check**. If an update is available, leave the room, return to the main menu, select **Update and restart** and confirm with **Install**.
4. After restarting, check the version in the **Network play** window title.

![Update settings with the stable and preview channel selected and startup checks enabled](screenshots/updates.png)

**Check GitHub at startup** checks in the background. You confirm each installation. Disable checks for offline play. Changing channels alone does not roll back the mod.

With the game closed, run `Обновить.cmd` in the `main` build folder to use the selected channel. For previews, you can also run `.\Geoplanetical-Coop.exe --update --preview` in PowerShell.

If the launcher kept the previous version, close the game and run `Откатить.cmd` to restore it. The Steam game version stays the same.

After updating, run the EXE from the main folder and keep the `versions` subfolders intact. Adjust the Steam path if you move the installation. Use a new save slot the first time you save. Rolling back to rc.5 requires Geoplanetical 1.2.7.

## First game

### Host

1. Choose **Multiplayer → Host**. Enter your name, a server name and the number of seats.
2. Under **Host network**, select Ethernet or Wi-Fi for a LAN game, or the Radmin VPN adapter if your friends use it. Set a password if you want one.
3. Select **Open session → Copy invite**. Send friends the `GC5-…` invite or give them the address and session code separately. Send the password separately.

<details>
<summary>Show the room creation screen</summary>

![Session form with fields for name, network, seats and password](screenshots/connect.png)

The screenshot uses `127.0.0.1` for a single-PC test. To play across computers, select an adapter your guests can reach.

</details>

### Guest

1. Choose **Multiplayer → Join**, enter your name and paste the invite in the field below.
2. Enter the password if prompted and select **Connect**.
3. Choose a country and party in the lobby. Type a country name and press **Enter** to search. The ruling party is selected by default. To watch, select **Spectator · no country or party**. Click **Ready** and confirm again if you change roles.

**A LAN game can run without internet** if the base game starts offline. For discovery, the host enables **Show on the selected network** before creating the room. Guests select **Join → Local network → Find rooms**. Rooms are hidden by default. Anyone on the selected network can enter a visible room without a password if none is set. Your player name is saved locally.

<details>
<summary>Set up LAN or Steam P2P</summary>

For LAN, use the same router or wired network. Check that Geoplanetical starts in Steam Offline Mode on every PC. Allow incoming connections in Windows only on a trusted private network. Gameplay uses TCP 41941 via `Geoplanetical-Coop.exe`. Discovery uses UDP 41942 via `runtime\node.exe`. If discovery fails over LAN or VPN, use an invite. LAN play requires no router port forwarding.

For experimental **Steam P2P**, both participants must have Steam running online. The host selects this mode and enters guests' SteamID64 values separated by commas. The guest enters the supplied `steam:ID` address and session code. A direct connection may reveal your network address to the other player. Connections between different accounts are still untested. If you run into trouble, try LAN or Radmin VPN.

</details>

Once everyone is ready, the host selects **Start game**. Wait for **In game** and **Watching** before unpausing. The host loads the campaign and sets the speed. Guests can join after the game starts. Use one game window per PC.

### Shared time and pause

**Space or the pause button** pauses the game for everyone. Any player controlling a country can resume at the host's previous speed, or at speed one if none was set. Automatic pauses when a guest opens a window affect only that guest. Spectators pause only their own view.

**Each game day**, the host waits until every player has applied the current date. A slow connection slows the group's calendar. Clients may briefly show adjacent dates during a transfer. The next day starts only when everyone has acknowledged the current one. The game never tries to catch up on lost time. Hover over **Multiplayer** to see who is still syncing. Spectators and lobby members without a playing seat do not affect speed.

To change countries, return to the main menu, choose a country and party again and confirm readiness. Guests select **Leave lobby** to leave. The host selects **Close session** to end the session. The × beside a disconnected player frees their seat.

![Both players have picked different countries and are ready for the host to start](screenshots/lobby.png)

## Features

<details>
<summary>Tab guide</summary>

| Tab | What you can do |
| --- | --- |
| Room | Set rules, admission, seat reservations and presets |
| Team | Assign permissions, transfer leadership, agree on decisions and tasks |
| Negotiations | Create a group, invite a mediator and sign an agreement |
| Map | Place markers, send coordinates, save bookmarks and share your camera |
| Archive | Resume a campaign, export a copy or transfer hosting |
| Connection | Check latency and traffic, open the log or request fresh data |
| World | Explore country statistics and events as a spectator |

</details>

### Sharing a country or leading separate nations

| Mode | How to play |
| --- | --- |
| Same country and party | Choose the same role and split duties. One player can handle the budget and construction while another manages diplomacy and defense. |
| Same country, different parties | Pick the same country and different parties. Use the country channel together and each party's channel for private plans. |
| Different countries | Lead your own nations, coordinate actions, make peace or fight independent wars. |
| Spectator | Follow the world map, wars and border changes without choosing a country or party. |

The first player to choose a country becomes its leader. Under **Team**, the leader or host assigns permissions in six areas. You can transfer leadership, share tasks and agree on war and peace decisions. In-game party restrictions still apply. The host can play as the opposition.

Each player can issue orders within their permissions. The host processes them in sequence. If two people change the same setting, the last accepted value wins. The mod leaves the division of responsibilities up to you.

<details>
<summary>Show team permissions</summary>

![Team controls for the economy, defense, diplomacy, party, construction and domestic affairs](screenshots/team.png)

</details>

### Chat and negotiations

Chat works in the lobby and on the map. Type a message and press **Enter** or **Send**. Minimize with **×** or **Esc**. The button shows the unread count. The host keeps the last 80 public messages in memory, up to 320 characters each. New arrivals can read them too.

- Switch between public, country and party channels, direct messages and private groups. Quote a message, mention a player or invite a mediator. The host can pin important messages.
- In the peace window, send another country a proposal. The recipient sees the terms and deadline and can accept, decline or counter. The sender can withdraw the offer before a reply.
- Two countries can declare war on the same target one after the other. For independent fronts, each declares its own war through diplomacy, with separate orders, war scores and peace treaties. A province can change hands only once in the settlement. Joining as an ally puts both players in the same war.
- In **Negotiations**, you can sign a written agreement. Players are responsible for honoring it. Apply peace terms through the regular peace window.

![Peace offer from Ukraine to Russia with three response options](screenshots/peace.png)

<details>
<summary>Peace between players and two independent wars</summary>

1. As Russia's government, for example, open the war with Ukraine and the normal negotiation window. Choose, review and sign the terms. Remove all demands for a white peace. Fighting continues while the other side considers the offer.
2. A player controlling Ukraine's government receives an offer card. One response from the ruling party is enough. After signing, check both sides' war lists. The game decides for AI countries.
3. **Make a counteroffer** opens negotiations. The original offer stands until the counteroffer is sent. The sender can select **Withdraw offer**. Replaced or withdrawn terms cannot be answered. Each version of the treaty takes effect only once.
4. The recipient has 30 game days including the day of dispatch. After a rejection the sender must wait 30 days. The other side can propose terms immediately. Restart negotiations if the signing party loses authority.

Independent wars need no special room setting. You cannot start a second war between the same two countries. If both war slots are already occupied, the game rejects another declaration.

You cannot claim a province occupied by a participant in another war or take a player's last province in multiplayer. Check available provinces again after the first peace. If the country still exists, the second conflict can continue until a separate settlement.

</details>

### Markers, cameras and shared plans

1. Select a chat channel. Its members will see markers sent there.
2. In **Map**, choose a type, label, color and duration. **Alt + right-click** a location on Earth. The marker stays at its coordinates as you turn the globe.
3. Pick two points for an arrow. For a line or area, pick several points and press **Enter**. Use **Esc** to discard the draft.

**Share coordinates** sends the center of your view. Recipients can jump there with **Show on map**. You can bookmark a location, rally the group, show your cursor or let another player follow your camera. Check the recipients before sharing. Sharing stops when channel membership changes.

<details>
<summary>Show map tools</summary>

![Marker type, color and duration, coordinate sharing and camera controls](screenshots/map-tools.png)

</details>

### Spectators

Guests can choose to watch from the start. This clears and hides their country and party selection. A spectator uses one seat. The host remains a player. In a running campaign, select **Start spectating**. Explore the political map, population, GDP, wars and border history. Spectators can move the camera freely and chat. They have no country to control and can leave without pausing play.

Drag the globe, zoom with the wheel and hover over territory to see the country and population. Open the wars list to see the sides. The host sends date, border and war updates. Use **Multiplayer** or **Esc** for participants and chat. Cabinet controls, orders, private negotiations and saves are unavailable to spectators.

To play, select **Back to lobby**, clear the spectator option, choose a country and party and select **Ready**.

![Spectator globe with no country selected](screenshots/world-map.png)

### Connection and window controls

Drag **Multiplayer** with the left mouse button or focus it with **Tab** and move it with **Alt + arrow keys**. The game remembers its position. Drag the title bar to move a window or the bottom-right corner to resize it. The game stores separate layouts for joining, the lobby and diplomacy. In narrow windows chat moves below the player list. Adjust opacity under **⚙**.

Hover over the button for details. A green globe means the connection is healthy. Orange indicates at least 250 ms of latency or a pending day acknowledgement. Red means disconnected. Guests see their ping to the host. The host sees the highest guest ping and a tooltip naming the guest and indicating spectator status. The number disappears when there are no guests. **Connection** shows per-connection statistics, a command log and **Request refresh** to fetch game data again.

| Shortcut | Action |
| --- | --- |
| **Ctrl + Shift + M** | Open or minimize the multiplayer window |
| **Ctrl + Shift + H** | Hide or show the entire mod interface |
| **Ctrl + Shift + R** | Reset window positions, sizes and opacity |

<details>
<summary>Show connection statistics</summary>

![Connection tab showing ping, jitter, disconnects and the command log](screenshots/network.png)

</details>

## Saves

### Continue alone as a guest

1. During a campaign, select **Multiplayer → Save a personal copy** or **Esc → Save**. For a specific date, pause with **Space** first.
2. Name a new slot and wait for confirmation that the game has written the save. You will have a regular `.gsav` file on your PC.
3. Leave the campaign and lobby. Load the slot from the regular Geoplanetical 1.2.8 menu. You can play offline without the mod or host, continuing with your own country and party from the date of the copy.

Your solo campaign progresses independently. Accepted peace treaties carry over. Pending offers stay in multiplayer. In your copy the war continues and you can negotiate with the AI. Chat, the invite and player list stay out of the personal file. Spectators cannot make personal saves.

<details>
<summary>Recover an interrupted save transfer</summary>

The host takes any day calculation already in progress into account. Speed stays the same, though packaging the save can cause a brief delay. Even when the bar reaches 100%, wait for write confirmation.

If disconnected, keep the game open. The host keeps unfinished transfers for up to two minutes. Transfer resumes at the first missing block, then the mod checks SHA-256. Incomplete or damaged data never reaches the slot. Request another copy if the timeout expires, you close the game or the host ends the session.

</details>

### Resume with the group

Create a new room and send a fresh invite. Choose the procedure that matches your save.

| Save type | How to load it | Retention |
| --- | --- | --- |
| Mod checkpoint | The host opens **Archive**, finds the right date and roster and selects **Resume**. | The last six unpinned checkpoints per campaign and game version. Manual checkpoints are pinned automatically. |
| Host's regular `.gsav` file | Wait for guests to be ready and open the game's load menu, also available via **Load game** in the lobby. The file sets the host's role. Guests need no file. | The last three automatic copies per campaign. Manual slots and older copies without an autosave flag are kept. |

The host can save from the regular menu. **Multiplayer → Back up now** creates a separate `Coop-D<day>-<number>` slot. By default, automatic backups run every 30 game days or after 10 minutes if the date has changed. You can choose 7 days, 90 days or **Manual**.

<details>
<summary>Resume an older campaign and restore roles</summary>

Keep the original copy before moving from 1.2.7. The host can open the old checkpoint and continue on 1.2.8.

For 0.5.0 and 0.5.1 saves, the mod searches the host's computer for the latest roster matching campaign and date. It matches seats by local profile regardless of chat name. Check any suggested role and select **Ready**. You can change it before joining. Choose roles manually if the roster is unknown. Spectators stay without a country even if the old roster listed one.

</details>

### Transfer hosting

1. The future host enables incoming copies in **Archive**. The current host names that player as backup and selects **Transfer hosting**.
2. Wait for confirmation and match the short copy ID against the archive. Different copies may have the same date.
3. Everyone returns to the menu. The new host creates a room, selects the confirmed copy in the archive, picks a country and party and sends invites. Actions after the last transferred copy may be lost.

Enable incoming copies and designate the backup again for a new campaign, after leaving the role or after restarting the client.

A `.gcpack` export transfers a multiplayer campaign. It may include the roster, profile IDs and part of the public chat. Share it only with trusted participants.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| GitHub returns 404 or the launcher reports an access error | Download **win64.zip** manually from [Releases](https://github.com/palinvita55-del/Geoplanetical-MP/releases). See [Updates](#updates). |
| **Multiplayer** is missing | Start the mod EXE, check **Mods → Geoplanetical MULTIPLAYER** and restart the game. Try **Ctrl + Shift + H** and **Ctrl + Shift + R**. |
| A guest cannot find the room | Check adapters and try an invite. On a trusted private network the game uses TCP 41941 and discovery uses UDP 41942. |
| Joining fails after an update | Compare the game, mod and other enabled mods. Run `Проверить файлы.cmd` and `Проверить игру.cmd`. Check for conflicts with script mods. |
| The date is stuck | Hover over **Multiplayer**. If a name appears, wait for that player to sync. Play resumes automatically. If paused, press **Space**. |
| A guest disconnects | Keep the game open to reconnect. After restarting, choose **Join → Recent**. Ask for a new invite if the host recreated the room. |

LAN and Radmin VPN are the primary connection options. Steam P2P and voice chat are experimental. Play on a trusted network. Messages pass through the host. Keep invites, profile files and campaign archives private.

<details>
<summary>Automatic pauses and reconnecting</summary>

The mod checks date, country, party, permissions and wars. After two consecutive mismatches it requests fresh data. Use **Refresh map** for a manual check.

If a player disconnects, the game pauses for everyone. Press **Space** once they return or their seat is freed. Check the last action after reconnecting. Commands with an unknown outcome are never replayed automatically.

Ping includes network transfer and message processing delays on both PCs. If it rises only during save transfers, the host can limit their speed in **Room**. For high latency in an empty lobby, compare LAN and VPN if both are available.

A disconnected seat stays reserved for up to five minutes. After a crash, restart the launcher, select **Join → Recent**, choose the room and click **Connect**. Re-enter the password if needed. Returning to your role requires the same profile, an open session and a reserved seat. Leaving explicitly or being removed frees the seat. If the host restarts, they create a new room and load the shared copy.

</details>

<details>
<summary>Connection history and local profile</summary>

`%LOCALAPPDATA%\Geoplanetical Coop\network-v5.json` stores up to six recent connections, favorite rooms, invite codes, rejoin data and up to 96 campaign roster records. Rejoin data lasts 24 hours after a successful connection. Seats in open rooms stay reserved for up to five minutes. The profile stores no passwords.

Keep this file private. **Clear** under recent sessions removes connection history and rejoin data. Campaign rosters remain in the profile.

</details>

<details>
<summary>Compatibility, disabling and removing the mod</summary>

If the simulation checksum changes after a game update, wait for a compatible mod release. Do not replace Steam files to bypass the check. Keep the launcher's local debugging interface at `127.0.0.1` accessible only on this computer.

To disable the mod, turn it off under **Mods** and restart the game. To remove it, close the game and launcher, remove the launch line you added in Steam and back up any campaigns you want to keep. Delete the mod installation folder and `%APPDATA%\Geoplanetical\mods\geoplanetical-coop\mod.json`. Optionally remove the profile file to erase history and rosters. Leave regular saves and other mods intact.

</details>

## Further reading

[120 features and limitations (Russian)](../ВОЗМОЖНОСТИ.md) · [Developer tests (Russian)](TESTING.md) · [Gallery](screenshots) · [All releases](https://github.com/palinvita55-del/Geoplanetical-MP/releases)

## Build from source

These steps apply to this branch. For published versions, see [rc.10 sources for Geoplanetical 1.2.8](https://github.com/palinvita55-del/Geoplanetical-MP/tree/v1.0.0-rc.10#сборка-из-исходников) or [0.5.1 for Geoplanetical 1.2.7](https://github.com/palinvita55-del/Geoplanetical-MP/tree/v0.5.1).

For play, use the win64 ZIP. It includes four modules for the in-game self-check. The source archive includes the full tests, launcher source and build settings. Extract it into a separate directory. If you use an archive, run `git init` there so the launcher recognizes a working copy without a release manifest.

Building the launcher requires Rust with edition 2024 support and the MSVC tools. To run it, place the 64-bit Windows executable for Node.js 24.22.1 at `runtime/node.exe`. The packaged ZIP already includes both executables.

```powershell
cargo test --locked --release
cargo build --locked --release
Copy-Item -LiteralPath .\target\release\geocoop.exe -Destination .\Geoplanetical-Coop.exe
```

`src` contains the launcher and network transport. `web` contains the interface, network sessions and game adapter. `tests` holds the tests. See `docs/TESTING.md` in the source archive for commands and expected results. Third-party licenses are in [THIRD-PARTY-NOTICES.txt](../THIRD-PARTY-NOTICES.txt) and [runtime/LICENSE](../runtime/LICENSE).
