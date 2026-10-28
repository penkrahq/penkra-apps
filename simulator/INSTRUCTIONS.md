# Simulator

Simulator runs saved iPhone, iPad, and Android devices inside Penkra so an agent and a person can
watch an app run together.

## It has no operations

Simulator is a visual App. It declares no agent operations and no controller, so there is nothing to
invoke and no result to parse. Everything happens on its visible tab, through Penkra's own tab
operations: read the tab to see the current state, and click or type to drive it.

This means the tab is the source of truth. Device state, readiness, and errors are what the tab
shows, not something a return value reports.

## When to use it

Use Simulator when the user needs to see software actually running on a device — checking that a
build launches, reproducing a bug that only appears on one platform, walking through a flow, or
capturing what a screen really looks like.

It is not for writing or inspecting code, and it is not a design surface. A mockup of an app screen
belongs in Canvas; running the real app belongs here.

## What you will see

A saved device is created from a platform runtime and a device type. It never requires a project —
a device exists on its own and outlives anything installed on it.

Opening one moves through **Preparing**, then **Booting**, then **Ready**. Only a Ready device can
be interacted with, and reaching Ready can take a while on first boot. Wait for the tab to show
Ready rather than assuming a device is usable because it was opened.

A Ready iOS or iPadOS device exposes a UDID; a Ready Android device exposes an ADB serial. These
identify the running device to external tooling.

## One device at a time

A live device is held by a lease owned by one App tab. If another tab holds it, the device cannot be
driven from here — ask the user to switch to that tab or stop the device there. Do not try to take
the lease.

Stopping releases the lease and keeps the saved device and its OS data intact.

## Destructive actions belong to the user

**Erase** resets the device's OS data and keeps the saved device. **Delete** removes the saved
device entirely. Both require confirmation, both are unavailable while the device is leased, and
neither is a step an agent takes on its own initiative. They happen when the user asks for them.

Installing runtimes and approving trusted prerequisites are owned by Penkra, not by Simulator and
not by an agent.
