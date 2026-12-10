import { exportDemoPackage, importDemoPackage, resetToSeed, testLlmConnection } from '../lib/index.js'
import { escapeHtml as e } from '../core/dom.js'

export async function mountSettingsPage(el, { store, on }) {
  const config = store.getState().llmConfig
  el.innerHTML = '<h1>演示设置</h1><h2>演示数据包</h2><p>刷新会恢复样例数据。可先导出本次练习、报告和计划。</p>'
    + '<div class="actions"><button data-export>导出演示包</button><label>导入 JSON<input type="file" accept=".json" data-import></label>'
    + '<button class="secondary" data-reset>恢复样例数据</button></div>'
    + '<h2>模型设置</h2><p>联调阶段使用本地规则。设置仅保存在此浏览器。</p><form>'
    + '<label class="choice"><input type="checkbox" name="enabled" ' + (config.enabled ? 'checked' : '') + '> 启用模型增强</label>'
    + '<label>接口地址<input type="url" name="baseUrl" required value="' + e(config.baseUrl) + '"></label>'
    + '<label>API Key<input type="password" name="apiKey" autocomplete="off" value="' + e(config.apiKey) + '"></label>'
    + '<label>模型名称<input name="model" required value="' + e(config.model) + '"></label>'
    + '<button>保存设置</button> <button type="button" class="secondary" data-test>测试连接</button></form>'
  on('submit', 'form', (event, form) => {
    event.preventDefault()
    const input = new FormData(form)
    store.setState({ llmConfig: { ...store.getState().llmConfig, enabled: input.has('enabled'),
      baseUrl: input.get('baseUrl'), model: input.get('model'), apiKey: input.get('apiKey') } })
    store.showToast('设置已保存。')
  })
  on('click', '[data-test]', async () => store.showToast((await testLlmConnection(store.getState().llmConfig)).message))
  on('click', '[data-export]', async () => {
    const json = await exportDemoPackage()
    const url = URL.createObjectURL(new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'review-demo.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  })
  on('change', '[data-import]', async (_, input) => {
    const file = input.files[0]
    input.value = ''
    if (!file || !window.confirm('使用演示包替换当前练习数据？')) return
    let json
    try { json = JSON.parse(await file.text()) } catch { throw new Error('请选择有效的 JSON 演示包。') }
    const result = await importDemoPackage(json)
    store.showToast('已导入 ' + result.questionCount + ' 道题。')
  })
  on('click', '[data-reset]', async () => {
    if (!window.confirm('清除本次练习记录并恢复样例？')) return
    await resetToSeed()
    store.showToast('样例数据已恢复。')
  })
}
