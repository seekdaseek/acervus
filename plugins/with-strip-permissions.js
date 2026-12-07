// acervus never reads or writes shared storage and never dumps system state. Libraries and the template add these
// permissions anyway; mark them for removal so the merged release manifest does not request them.
const { withAndroidManifest } = require('expo/config-plugins')

const STRIP = [
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.WRITE_EXTERNAL_STORAGE',
  'android.permission.DUMP',
]

module.exports = (config) =>
  withAndroidManifest(config, (cfg) => {
    const m = cfg.modResults.manifest
    m.$['xmlns:tools'] = m.$['xmlns:tools'] || 'http://schemas.android.com/tools'
    const list = m['uses-permission'] || []
    // drop any existing declaration of these, then add one removal marker each (the marker also strips copies merged in from libraries)
    m['uses-permission'] = list.filter((p) => !STRIP.includes(p.$['android:name']))
    for (const name of STRIP) m['uses-permission'].push({ $: { 'android:name': name, 'tools:node': 'remove' } })
    return cfg
  })
