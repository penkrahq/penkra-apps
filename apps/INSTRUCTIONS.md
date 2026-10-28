# Apps

Apps is Penkra's registry and installation manager. It reads immutable registry listings and manages
which Apps are installed in the current Space.

Four things it deals with have separate lifecycles and are easy to confuse: an **installation**, the
**data** an App retains after being uninstalled, a **registry listing**, and an **open App tab**.
Removing one does not remove the others.

## Apps list is the source of truth

`apps list` says what is installed in this Space. Nothing else does. A directory in the source tree,
a similarly named provider plugin, a Skill that mentions an App, or a registry listing that exists
are none of them evidence that an App is installed and usable here.

Resolve the exact App and its current state from Apps itself before acting on it, and re-read rather
than assuming an earlier result still holds.

Apps cannot manage its own installation.

Use `apps open --slug <installed-slug>` to open an installed App in the current Thread. Use the slug returned by `apps list`.

## Permissions belong to the user

Every App declares the permissions it needs, and granting them is the user's decision, made per
installation. A permission granted to one App says nothing about another, and a permission granted
to a previous version does not carry forward when a new version declares more.

Read `listings.open` before installing or updating, so the version and its permissions are known
before anything changes. Installing on the user's behalf without them seeing what is being granted
is not a shortcut, it is a decision taken from them.

## Install, uninstall, and remove-data are three different effects

Installing adds an App to the Space. Updating moves an installation to an exact version and may
introduce permissions the user has not yet granted. Uninstalling removes the App and takes an
explicit choice about whether its data is retained. Removing data permanently destroys what
uninstalling retained, and nothing undoes it.

Treat that last one as its own decision, made explicitly by the user, after the App is already
uninstalled. Approval to uninstall is not approval to erase.

## After installing

Use the installed App's own `<slug> --help` for what it can do. Apps tells you an App is present;
it does not describe how that App works, and its own help is always the better guide.
