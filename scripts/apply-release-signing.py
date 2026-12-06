#!/usr/bin/env python3
"""android/ is generated and git-ignored, so the release signing hook lives here. Run after `expo prebuild` (idempotent).
The keystore and its passwords stay OUTSIDE the repo: ACERVUS_SIGNING_PROPS (default /Volumes/D/_keys/acervus/acervus-gradle.properties)."""
import re, sys
f = 'android/app/build.gradle'
s = open(f).read()
if 'acervusSigning' in s:
    print('already applied'); sys.exit(0)
loader = '''def acervusSigning = new Properties()
def acervusPropsFile = new File(System.getenv('ACERVUS_SIGNING_PROPS') ?: '/Volumes/D/_keys/acervus/acervus-gradle.properties')
if (acervusPropsFile.exists()) acervusPropsFile.withInputStream { acervusSigning.load(it) }

'''
s = s.replace('android {\n', loader + 'android {\n', 1)
s = s.replace('''    signingConfigs {
        debug {''', '''    signingConfigs {
        release {
            if (acervusSigning.getProperty('ACERVUS_STORE_FILE')) {
                storeFile file(acervusSigning.getProperty('ACERVUS_STORE_FILE'))
                storePassword acervusSigning.getProperty('ACERVUS_STORE_PASSWORD')
                keyAlias acervusSigning.getProperty('ACERVUS_KEY_ALIAS')
                keyPassword acervusSigning.getProperty('ACERVUS_KEY_PASSWORD')
            }
        }
        debug {''', 1)
s = s.replace('''            signingConfig signingConfigs.debug
            def enableShrinkResources''', '''            signingConfig acervusSigning.getProperty('ACERVUS_STORE_FILE') ? signingConfigs.release : signingConfigs.debug
            def enableShrinkResources''', 1)
open(f, 'w').write(s)
print('applied')
