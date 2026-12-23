# Plan: the Roblox module

Status: **planned, not built.** API facts were read from Roblox's docs on 2026-12-23. No live calls were made, so check anything marked *(verify)* before building on it.

## What it is

An optional add-on, just like ER:LC. Bots that don't use it don't load it.

```ts
import { createBot } from 'scaffoldjs';
import { roblox } from 'scaffoldjs/roblox';

createBot({ modules: [roblox()] }).start();
```

```ts
import { getRobloxUser, getGroupRole, setGroupRole } from 'scaffoldjs/roblox';

const user = await getRobloxUser('Builderman'); // { id, name, displayName, avatarUrl }
const role = await getGroupRole(user.id);       // { id, name, rank } or undefined
await setGroupRole(user.id, 'Officer');
```

It follows the same rules as `scaffoldjs/erlc`:

- Settings come from `.env`. Without them the module says what is missing, and the bot keeps running.
- Lookups that fail because of the user ("no Roblox user called X") throw `UserError`, so the user gets a clear private message.
- `npx scaffoldjs add roblox` asks what you want and writes small example commands.

## Settings

| `.env` | Needed for |
| --- | --- |
| `ROBLOX_API_KEY` | Everything except looking up users. Made at create.roblox.com > Open Cloud > API Keys |
| `ROBLOX_GROUP_ID` | Group features |
| `ROBLOX_UNIVERSE_ID` | Messages, bans and data stores for your own game |

Roblox switches keys off after 60 days without use, so "key stopped working" needs its own clear error.

## Build order

### 1. Users and groups

Most Discord bots for Roblox communities need this, and it is a good lesson on calling a web API.

| Feature | Request | Key permission | Limit |
| --- | --- | --- | --- |
| Name to ID | `POST users.roblox.com/v1/usernames/users` | none *(verify)* | not documented |
| Profile | `GET users.roblox.com/v1/users/{id}` | none *(verify)* | not documented |
| Avatar picture | `GET thumbnails.roblox.com/v1/users/avatar-headshot` | none *(verify)* | not documented |
| Rank in the group | `GET cloud/v2/groups/{g}/memberships?filter=user == 'users/{id}'` | none listed | 300/min |
| List ranks | `GET cloud/v2/groups/{g}/roles` | `group:read` | 300/min |
| Change rank | `POST cloud/v2/groups/{g}/memberships/{m}:assignRole` and `:unassignRole` | `group:write` | 300/min |
| Join requests | `GET .../join-requests`, `POST .../join-requests/{id}:accept` or `:decline` | `group:read`, `group:write` | 300/min, 100/min |

`cloud/v2` means `https://apis.roblox.com/cloud/v2`, with the key in the `x-api-key` header.

Example commands: `/roblox-user`, `/group-rank`, `/group-promote`, and `/group-requests` with Accept and Decline buttons.

Watch out for:

- Looking up a name only exists in Roblox's older API, which they mark as experimental. Keep it in one function so it is easy to replace.
- The group API is in beta.
- Changing a rank needs the membership ID, so it takes two requests.
- Never let staff give a rank equal to or above their own. This needs account linking (step 2). Until then, require a Discord permission and set a highest allowed rank.

### 2. Linking Discord and Roblox accounts

Proves who someone is, so ranks can become Discord roles.

- **Start with a code in the profile.** The bot gives a short code, the user puts it in their Roblox "About" text, and the bot checks it. No website needed.
- **Maybe later: Roblox login (OAuth 2.0).** Nicer to use, but needs a public website, ID verification, and a review by Roblox before more than 10 people can use it. Too much for a first version.

Links must be saved. The module takes a small storage object (`get`, `set`, `delete`), with a file version included. That also makes a good database lesson.

Then `syncRoles(member, { Officer: 'discord-role-id' })` gives the matching Discord roles.

### 3. Your own game

| Feature | Request | Key permission | Notes |
| --- | --- | --- | --- |
| Message all servers | `POST cloud/v2/universes/{u}:publishMessage` | `universe-messaging-service:publish` | Up to 1 KiB per message |
| Ban and unban | `PATCH cloud/v2/universes/{u}/user-restrictions/{id}` | `universe.user-restriction:write` | Beta. 10 changes per user per 5 min |
| See a ban | `GET` the same address | `universe.user-restriction:read` | Beta |
| Read saved data | `GET cloud/v2/universes/{u}/data-stores/{ds}/entries/{id}` | `universe-datastores.objects:read`, `universe-datastores.versions:read` | |

Example commands: `/game-announce`, `/game-ban`, `/game-unban`. Their Roblox side is a short Luau script that listens with `MessagingService:SubscribeAsync`.

Reading saved data comes first. Changing it can destroy a player's progress, so it should always need a confirm button and probably stays out of the first version.

### Not planned

**Webhooks.** Roblox sends them for things like subscriptions, refunds and data deletion requests, not for group or player activity. They also need a public web address.

## How to build it

- `src/roblox/api.ts`: one `request()` function using `fetch`. Adds the key, waits when Roblox says "too many requests" (429), and turns errors into plain English.
- `src/roblox/index.ts`: the module and the functions above. No extra package needed: Roblox has no official one that we found, and we use about a dozen requests. If it grows, look at `rozod` (updated November 2026).
- Remember users and group ranks for a minute, so autocomplete and busy commands don't hit the limits.
- Tests replace `fetch`, the same way as the ER:LC tests.

**It fits with ER:LC:** ER:LC players already have Roblox IDs. With linking, `/erlc-kick` could take a Discord user, and staff ranks could follow the Roblox group.

## Decide before starting

1. Which group features matter for the course: only looking up ranks, or changing them too?
2. Is a code in the profile good enough for linking? (Suggested: yes.)
3. Is step 3 needed? ER:LC servers can't use it, because it only works for games you own.

## Sources

- [Users](https://create.roblox.com/docs/cloud/reference/features/users.md) and [older Users API](https://create.roblox.com/docs/cloud/reference/features/users-legacy.md)
- [Groups](https://create.roblox.com/docs/cloud/reference/features/groups.md)
- [Messaging](https://create.roblox.com/docs/cloud/guides/usage-messaging.md)
- [Bans](https://create.roblox.com/docs/cloud/reference/features/bans-and-blocks.md)
- [Data stores](https://create.roblox.com/docs/cloud/reference/features/storage.md)
- [OAuth registration](https://create.roblox.com/docs/cloud/auth/oauth2-registration)
- [Webhooks](https://create.roblox.com/docs/en-us/cloud/webhooks/webhook-notifications.md)
- [API keys](https://create.roblox.com/docs/cloud/auth/api-keys.md)
