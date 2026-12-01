window.__ModuleLoader__.load({
  id: 'dsh-fingerprint-remover',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports

    var React = require('react')

    var ROUTE = '/dsh-fingerprint-remover'

    var FIELDS = [
      ['enabled', '总开关', '关闭后整个插件不再改写任何请求'],
      ['sanitizeUserMessages', '用户消息', '普通 user 消息里的指纹'],
      ['sanitizeRuntimeContext', '运行时上下文', 'runtime-context 快照里的路径与构建信息'],
      ['sanitizeAssistantMessages', '助手历史', 'assistant 消息、推理块、工具调用参数'],
      ['sanitizeToolResults', '工具结果', '工具返回的内容'],
      ['sanitizeToolDescriptions', '工具描述', '工具定义与参数说明'],
    ]

    var wrapStyle = {
      display: 'flex',
      flexDirection: 'column',
      gap: '10px',
      padding: '4px 0',
      fontSize: '13px',
    }

    var rowStyle = {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '16px',
    }

    var labelStyle = {
      display: 'flex',
      flexDirection: 'column',
      gap: '2px',
    }

    var hintStyle = {
      fontSize: '11px',
      opacity: 0.6,
    }

    var noteStyle = {
      fontSize: '13px',
      opacity: 0.7,
    }

    var trackOffStyle = {
      position: 'relative',
      display: 'inline-block',
      flex: '0 0 auto',
      width: '34px',
      height: '18px',
      borderRadius: '9px',
      background: 'rgba(127,127,127,0.4)',
      transition: 'background 0.15s',
      cursor: 'pointer',
    }

    var trackOnStyle = {
      ...trackOffStyle,
      background: '#3b82f6',
    }

    var thumbOffStyle = {
      position: 'absolute',
      top: '2px',
      left: '2px',
      width: '14px',
      height: '14px',
      borderRadius: '50%',
      background: '#fff',
      boxShadow: '0 1px 2px rgba(0,0,0,0.3)',
      transition: 'transform 0.15s',
    }

    var thumbOnStyle = {
      ...thumbOffStyle,
      transform: 'translateX(16px)',
    }

    function Switches() {
      var stateHook = React.useState({ status: 'loading', config: null, error: '' })
      var state = stateHook[0]
      var setState = stateHook[1]

      React.useEffect(() => {
        var alive = true
        fetch(ROUTE, { headers: { accept: 'application/json' } })
          .then((response) => {
            if (!response.ok) throw new Error('HTTP ' + response.status)
            return response.json()
          })
          .then((payload) => {
            if (alive) setState({ status: 'ready', config: payload, error: '' })
          })
          .catch((error) => {
            if (alive) {
              setState({
                status: 'error',
                config: null,
                error: error && error.message ? error.message : 'unknown error',
              })
            }
          })
        return () => {
          alive = false
        }
      }, [])

      var toggle = (field, value) => {
        setState((prev) => ({
          status: prev.status,
          error: '',
          config: { ...(prev.config || {}), [field]: value },
        }))
        fetch(ROUTE, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ [field]: value }),
        })
          .then((response) => {
            if (!response.ok) throw new Error('HTTP ' + response.status)
            return response.json()
          })
          .then((payload) => setState({ status: 'ready', config: payload, error: '' }))
          .catch((error) =>
            setState((prev) => ({
              status: prev.status,
              config: prev.config,
              error: error && error.message ? error.message : 'unknown error',
            })),
          )
      }

      if (state.status === 'loading') {
        return React.createElement('div', { style: noteStyle }, '正在读取配置…')
      }
      if (state.status === 'error') {
        return React.createElement(
          'div',
          { style: noteStyle },
          '配置读取失败：' + state.error,
        )
      }

      var config = state.config || {}
      var children = FIELDS.map(([field, label, hint]) => {
        var on = Boolean(config[field])
        return React.createElement(
          'div',
          { key: field, style: rowStyle },
          React.createElement(
            'span',
            { style: labelStyle },
            React.createElement('span', null, label),
            React.createElement('span', { style: hintStyle }, hint),
          ),
          React.createElement(
            'span',
            {
              role: 'switch',
              'aria-checked': on,
              tabIndex: 0,
              style: on ? trackOnStyle : trackOffStyle,
              onClick: () => toggle(field, !on),
              onKeyDown: (event) => {
                if (event.key === ' ' || event.key === 'Enter') {
                  event.preventDefault()
                  toggle(field, !on)
                }
              },
            },
            React.createElement('span', { style: on ? thumbOnStyle : thumbOffStyle }),
          ),
        )
      })
      if (state.error) {
        children.push(
          React.createElement('div', { key: '__error', style: noteStyle }, state.error),
        )
      }
      return React.createElement('div', { style: wrapStyle }, ...children)
    }

    exports.inject = ['slots']

    exports.apply = (ctx) => {
      try {
        ctx.slots.inject('plugins.bundle.config', () =>
          ctx.slots.register(
            {
              name: 'plugins.bundle.config',
              key: 'dsh-fingerprint-remover',
              inject: () => ({}),
            },
            Switches,
          ),
        )
      } catch (error) {
        // Older hosts without the config seat simply show no switches.
      }
    }

    return module.exports
  },
})
