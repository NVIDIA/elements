---
{
  title: 'Custom Events',
  description: 'Design custom events and invoker commands for NVIDIA Elements components, and query whether a command is available.',
  layout: 'docs.11ty.js'
}
---

# {{ title }}

Use events such as `close` to report user intent to the host application. For application-owned state, the application decides how to respond and updates the element. See [Stateless](/docs/api-design/stateless/).

```html
<nve-alert closable></nve-alert>

<script type="module">
  const alert = document.querySelector('nve-alert');
  alert.addEventListener('close', event => console.log(event));
</script>
```

## Compatibility

Events should not include verb/action style prefixing such as on or trigger. Frameworks may add a prefix such as `on` to event handlers. React uses `onClose={this.close}`, for example.

<nve-alert status="warning">Use lowercase kebab case for custom event names. Some frameworks normalize event names to lowercase. Use the platform spelling when listening for native events such as <code nve-text="code">beforetoggle</code>. See <a href="https://custom-elements-everywhere.com/">Custom Elements Everywhere</a> for framework compatibility.</nve-alert>

<nve-alert status="warning">Warning: avoid overloading existing default native custom events to avoid breaking user expectations on event behavior &nbsp;<a href="https://github.com/vmware-clarity/core/blob/main/projects/core/build/eslint-rules/reserved-event-names.js">(read more)</a></nve-alert>

## Invoker Commands

Use an invoker command when a control requests an action on another element. Set `command` to the action and `commandfor` to the target element's ID. Native buttons and supported Elements controls such as `nve-button` accept these attributes. To set the target in JavaScript, assign the element reference to `commandForElement`. See the [Invoker Commands API](https://developer.mozilla.org/en-US/docs/Web/API/Invoker_Commands_API).

Start custom command names with `--` and document each supported action in an `@command` JSDoc tag on the receiver. Handle the `command` event and read `CommandEvent.command` for the action and `CommandEvent.source` for the invoker. Command events do not bubble. If a component handles commands addressed to its children, listen in the capture phase and check that the target is one of the supported children.

### Request commands

When an application needs a chance to veto an action, pair a `--request-<action>` command with a cancelable `<action>-request` event. Dispatch the event before changing state. A listener can call `preventDefault()` during dispatch to cancel the request. If the request proceeds, recheck eligibility before performing the action because listeners can change state.

If the component also offers a direct `--<action>` command, use it when the application has already approved the action. The direct command skips the request event. Share eligibility checks, state updates, and completion events between the two commands.

For example, Workspace uses `--request-close` and `close-request` for user-facing close controls. An application can cancel the request, ask for confirmation, and invoke `--close` after approval. Both paths emit `close` when a panel closes. See [Close Confirmation](/docs/elements/workspace/#close-confirmation).

### Command availability

When availability depends on the receiver's state, expose a read-only `isCommandAvailable(command, context)` query that returns a Boolean. Pass the inputs the query needs in `context`, such as the panel ID in `context.value`. Share the eligibility checks between the query and execution, and check again at execution time because conditions can change.

After initial rendering, use the query to set `disabled` on the invoker. When the receiver emits `command-availability-change`, query again. The event signals that availability may have changed and carries no payload.

This example checks whether the user can request to close the Activity panel. See [Workspace](/docs/elements/workspace/#custom-panel-actions) and [Dashboard](/docs/elements/dashboard/#custom-panel-actions) for menu examples.

```html
<nve-button id="close-activity" command="--request-close" commandfor="activity-panel" disabled>
  Close Activity panel
</nve-button>

<nve-workspace id="workspace" closable>
  <nve-workspace-panel id="activity-panel">
    <nve-workspace-panel-header>Activity</nve-workspace-panel-header>
    <nve-workspace-panel-content>Recent activity</nve-workspace-panel-content>
  </nve-workspace-panel>
</nve-workspace>

<script type="module">
  import '@nvidia-elements/core/button/define.js';
  import '@nvidia-elements/core/workspace/define.js';

  const workspace = document.querySelector('#workspace');
  const closeButton = document.querySelector('#close-activity');
  const panel = document.querySelector('#activity-panel');

  function updateAvailability() {
    closeButton.disabled = !workspace.isCommandAvailable(closeButton.command, { value: panel.id });
  }

  workspace.addEventListener('command-availability-change', updateAvailability);
  await workspace.updateComplete;
  updateAvailability();
</script>
```
