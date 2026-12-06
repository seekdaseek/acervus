// Android only. Lets the app talk plain http to the developer's own machine (localhost, the emulator's host alias
// 10.0.2.2) so the emulator proof can use a local server; every other host stays https-only.
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins')
const fs = require('fs')
const path = require('path')

const XML = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">localhost</domain>
    <domain includeSubdomains="false">127.0.0.1</domain>
    <domain includeSubdomains="false">10.0.2.2</domain>
  </domain-config>
</network-security-config>
`

module.exports = (config) => {
  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const dir = path.join(cfg.modRequest.platformProjectRoot, 'app/src/main/res/xml')
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, 'acervus_network_security.xml'), XML)
      return cfg
    },
  ])
  return withAndroidManifest(config, (cfg) => {
    cfg.modResults.manifest.application[0].$['android:networkSecurityConfig'] = '@xml/acervus_network_security'
    return cfg
  })
}
