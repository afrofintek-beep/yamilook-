"""Add localized Bluetooth usage strings only to the generated KOSOLOLA target."""
import json
from pathlib import Path

messages = {
    'pt': 'A KOSOLOLA usa Bluetooth para encontrar pessoas próximas e trocar contactos após confirmação.',
    'en': 'KOSOLOLA uses Bluetooth to find people nearby and exchange contact details after confirmation.',
    'fr': 'KOSOLOLA utilise Bluetooth pour trouver des personnes à proximité et échanger des coordonnées après confirmation.',
    'ar': 'تستخدم KOSOLOLA البلوتوث للعثور على أشخاص قريبين وتبادل بيانات الاتصال بعد التأكيد.',
    'am': 'KOSOLOLA በአቅራቢያ ያሉ ሰዎችን ለማግኘትና ከማረጋገጫ በኋላ የመገናኛ መረጃ ለመለዋወጥ Bluetooth ይጠቀማል።',
    'sw': 'KOSOLOLA hutumia Bluetooth kupata watu walio karibu na kubadilishana taarifa za mawasiliano baada ya uthibitisho.',
    'ln': 'KOSOLOLA esalelaka Bluetooth mpo na koluka bato ya pene mpe kopesana ba kontakɛ nsima ya kondima.',
    'yo': 'KOSOLOLA ń lo Bluetooth láti rí àwọn tó wà nítòsí àti láti pààrọ̀ àlàyé ìbánisọ̀rọ̀ lẹ́yìn ìfọwọ́sí.',
    'sn': 'KOSOLOLA inoshandisa Bluetooth kutsvaga vanhu vari pedyo uye kuchinjana mashoko ekubatana mushure mekusimbisa.',
    'zu': 'I-KOSOLOLA isebenzisa i-Bluetooth ukuthola abantu abaseduze nokushintshisana ngemininingwane yokuxhumana ngemva kokuqinisekisa.',
}

def generate(root):
    project = root / 'App.xcodeproj/project.pbxproj'
    source = project.read_text()
    def add(anchor, line):
        nonlocal source
        if source.count(anchor) != 1:
            raise ValueError(anchor)
        source = source.replace(anchor, anchor + '\n' + line)

    group = 'ABCD12340000000000000001'
    build = 'ABCD12340000000000000002'
    ids = []
    for i, (lang, message) in enumerate(messages.items()):
        path = f'{lang}.lproj/InfoPlist.strings'
        file = root / 'App' / path
        file.parent.mkdir(exist_ok=True)
        file.write_text('"NSBluetoothAlwaysUsageDescription" = ' + json.dumps(message, ensure_ascii=False) + ';\n', encoding='utf-8')
        ref = f'ABCD123400000000000001{i:02X}'
        ids.append(ref)
        add('/* Begin PBXFileReference section */', f'{ref} = {{isa = PBXFileReference; lastKnownFileType = text.plist.strings; name = {lang}; path = "{path}"; sourceTree = "<group>"; }};')
        if lang != 'en':
            add('knownRegions = (', f'                {lang},')
    add('/* Begin PBXVariantGroup section */', f'{group} = {{isa = PBXVariantGroup; children = ({",".join(ids)},); name = InfoPlist.strings; sourceTree = "<group>"; }};')
    add('504EC3131FED79650016851F /* Info.plist */,', f'                {group},')
    add('/* Begin PBXBuildFile section */', f'{build} = {{isa = PBXBuildFile; fileRef = {group}; }};')
    add('504EC3121FED79650016851F /* LaunchScreen.storyboard in Resources */,', f'                {build},')
    project.write_text(source)

if __name__ == '__main__':
    generate(Path('ios-kosolola/App'))
