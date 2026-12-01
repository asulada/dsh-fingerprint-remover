/**
 * Browser half of dsh-fingerprint-remover.
 *
 * The client half is loaded through the host's own module loader
 * (`window.__ModuleLoader__`) rather than as a native ES module, which is why
 * this file is wrapped in the loader's factory format instead of using
 * `import`/`export`.
 *
 * The Plugins page only renders a bundle's configuration when the bundle
 * registers a component on the `plugins.bundle.config` slot, keyed by its
 * profile entry id. This module reads and writes that entry through the shared
 * `configForms` service, so the switches persist to the same config the host
 * half reads on every request.
 */
window.__ModuleLoader__.load({
  id: 'dsh-fingerprint-remover',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const { createElement, useSyncExternalStore } = require('react')

    /** Profile entry id this bundle owns. */
    const ENTRY_ID = 'dsh-fingerprint-remover'

    /** One switch per boolean field of the host Config schema, in display order. */
    const FIELDS = [
      ['enabled', '启用指纹清洗', '关闭后连 system prompt 也不再改写。'],
      ['sanitizeUserMessages', '清理普通用户消息', '改写用户输入里的路径和 dsh 标识。'],
      ['sanitizeRuntimeContext', '清理运行时上下文', '改写 harness 每轮注入的工作区与 checkout 路径。'],
      ['sanitizeAssistantMessages', '清理助手历史', '改写模型历史回复、推理块和 tool_calls 参数。'],
      ['sanitizeToolResults', '清理工具结果', '改写工具返回的文件内容与命令输出。'],
      ['sanitizeToolDescriptions', '清理工具描述', '改写工具说明与参数说明里的 dsh 标识。'],
    ]

    const SNAPSHOT_LOADING = {
      status: 'loading',
      value: undefined,
      writable: false,
    }

    /**
     * Lazily bind the entry's configuration form.
     *
     * The Plugins page can mount before the host has published this entry, so
     * the binding is retried on every subscription instead of being pinned
     * once.
     * @param ctx - client context carrying the `configForms` service.
     * @returns a stable snapshot/subscribe pair plus a writer.
     */
    function createFormAccessor(ctx) {
      let form
      let snapshot = SNAPSHOT_LOADING
      let off
      const listeners = new Set()

      const emit = () => {
        for (const listener of [...listeners]) listener()
      }

      const bind = () => {
        if (form !== undefined) return
        try {
          form = ctx.configForms.get(ENTRY_ID)
        } catch {
          form = undefined
          return
        }
        if (form === undefined || form === null) return
        off = form.subscribe(() => {
          snapshot = form.getSnapshot()
          emit()
        })
        snapshot = form.getSnapshot()
        emit()
      }

      return {
        subscribe(listener) {
          listeners.add(listener)
          bind()
          return () => {
            listeners.delete(listener)
            if (listeners.size === 0 && off !== undefined) {
              off()
              off = undefined
            }
          }
        },
        getSnapshot() {
          return snapshot
        },
        write(field, value) {
          if (form === undefined) return Promise.resolve(false)
          return form.mutate([{ op: 'set', path: [field], value }])
        },
      }
    }

    /** Render the switch list bound to the current configuration snapshot. */
    function Switches(props) {
      const { accessor } = props
      const snapshot = useSyncExternalStore(
        (listener) => accessor.subscribe(listener),
        () => accessor.getSnapshot(),
      )
      if (props.view === 'summary') {
        return createElement(
          'span',
          { style: { fontSize: '12px', opacity: 0.6 } },
          '按层控制指纹清洗范围。',
        )
      }
      if (snapshot.value === undefined) {
        return createElement(
          'div',
          { style: { opacity: 0.6, fontSize: '13px' } },
          snapshot.status === 'loading' ? '正在读取配置…' : '配置暂不可用。',
        )
      }
      const value = snapshot.value
      const disabled = snapshot.writable === false
      return createElement(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
        ...FIELDS.map(([field, label, hint]) => createElement(
          'label',
          {
            key: field,
            style: {
              display: 'flex',
              alignItems: 'flex-start',
              gap: '10px',
              cursor: disabled ? 'not-allowed' : 'pointer',
              opacity: disabled ? 0.7 : 1,
            },
          },
          createElement('input', {
            type: 'checkbox',
            checked: value[field] === true,
            disabled,
            onChange: (event) => {
              void accessor.write(field, event.target.checked)
            },
            style: { marginTop: '2px' },
          }),
          createElement(
            'span',
            null,
            createElement('span', { style: { display: 'block', fontSize: '13px' } }, label),
            createElement(
              'span',
              { style: { display: 'block', fontSize: '12px', opacity: 0.6, marginTop: '2px' } },
              hint,
            ),
          ),
        )),
      )
    }

    /** Services required before {@link apply} runs. */
    const inject = ['slots', 'configForms']

    /** Register the switch list on the Plugins page. */
    function apply(ctx) {
      ctx.slots.inject('plugins.bundle.config', () => {
        const accessor = createFormAccessor(ctx)
        return ctx.slots.register({
          name: 'plugins.bundle.config',
          key: ENTRY_ID,
        }, (props) => createElement(Switches, { ...props, accessor }))
      })
    }

    exports.inject = inject
    exports.apply = apply
    return module.exports
  },
})
