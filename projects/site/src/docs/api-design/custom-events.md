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

When availability depends on the receiver's state, expose a read-only `isCommandAvailable(command, context)` query that returns a Boolean. Read the same command inputs from `context` that execution reads from `CommandEvent.source`. Accept a plain context object or the invoker itself. Share eligibility checks between the query and execution, and check again at execution time because conditions can change. The query must ignore the disabled state of the invoker.

When offering availability, expose the query on each supported command target. A container can use `context.value` to identify a child. A command addressed to the child already identifies it, so the child's query supplies its own identity, ignores `context.value`, and reads additional inputs such as placement. Delegate to shared container logic when the container owns execution.

Emit `command-availability-change` on each affected command target when availability may have changed. The event carries no payload; listeners query again. Include changes to ownership and connection. When notifying child targets directly, use non-bubbling events so they do not duplicate the container's notification. Availability reports current eligibility, not a guarantee of request approval or browser permission.

Supported Elements buttons and menu items can choose `command-unavailable="disabled"` or `command-unavailable="hidden"`. Both query and observe their command target without application listeners. An absent or invalid value turns this behavior off. Targets without `isCommandAvailable` keep normal command behavior.

The `disabled` policy adds command unavailability to the effective `disabled` property. The `hidden` policy removes unavailable controls from layout without changing their disabled state. Both policies preserve application-authored `disabled` and `hidden` attributes. Removing or changing the policy clears only its derived effect.

This example checks whether the user can request to close the Activity panel. See [Workspace](/docs/elements/workspace/#custom-panel-actions) and [Dashboard](/docs/elements/dashboard/#custom-panel-actions) for menu examples.

```html
<nve-button command="--request-close" commandfor="activity-panel" command-unavailable="disabled">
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
</script>
```

Changes to `command`, `value`, and the target refresh availability during control updates. After changing additional imperative inputs, such as `placement` on the invoker, call `refreshCommandAvailability()`. Use the same method after inserting or replacing an attribute-referenced target outside the initial connection lifecycle. Refresh after inserting an explicit target if its definition became available before insertion. This experimental behavior does not continuously observe the DOM for target changes.
