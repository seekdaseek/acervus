// Release builds minify with R8, which strips the Room-generated WorkDatabase_Impl that WorkManager
// (used by expo-background-task) needs at startup. Keep it.
const { withDangerousMod } = require('expo/config-plugins')
const fs = require('fs')
const path = require('path')
const RULES = `
# acervus: WorkManager / Room
-keep class androidx.work.impl.WorkDatabase_Impl { *; }
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class androidx.work.** { *; }
`
module.exports = (config) =>
  withDangerousMod(config, ['android', async (cfg) => {
    const f = path.join(cfg.modRequest.platformProjectRoot, 'app/proguard-rules.pro')
    const cur = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''
    if (!cur.includes('acervus: WorkManager')) fs.writeFileSync(f, cur + RULES)
    return cfg
  }])
