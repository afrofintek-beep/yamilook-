# Optional for pre-iOS 27 devices. Requires the xcodeproj gem and two signed profiles.
require 'xcodeproj'
require 'fileutils'
Dir.chdir('ios-kosolola/App')
project = Xcodeproj::Project.open('App.xcodeproj')
app = project.targets.find { |t| t.name == 'App' }
raise 'Unexpected template' unless app && !project.targets.any? { |t| t.name == 'Broadcast' }
group = 'group.com.kosolola.app'
entitlements = 'App/App.entitlements'
caps = Xcodeproj::Plist.read_from_path(entitlements)
caps['com.apple.security.application-groups'] = (Array(caps['com.apple.security.application-groups']) + [group]).uniq
FileUtils.mkdir_p('Broadcast')
Xcodeproj::Plist.write_to_path(caps, entitlements)
Xcodeproj::Plist.write_to_path({'com.apple.security.application-groups'=>[group]}, 'Broadcast/Broadcast.entitlements')
File.write('Broadcast/SampleHandler.swift', "import LiveKit\nclass SampleHandler: LKSampleHandler {}\n")
Xcodeproj::Plist.write_to_path({
  'CFBundleDisplayName'=>'MOKUBICO', 'CFBundleExecutable'=>'$(EXECUTABLE_NAME)',
  'CFBundleIdentifier'=>'$(PRODUCT_BUNDLE_IDENTIFIER)', 'CFBundleName'=>'$(PRODUCT_NAME)',
  'CFBundlePackageType'=>'XPC!', 'CFBundleVersion'=>'$(CURRENT_PROJECT_VERSION)',
  'CFBundleShortVersionString'=>'$(MARKETING_VERSION)',
  'NSExtension'=>{'NSExtensionPointIdentifier'=>'com.apple.broadcast-services-upload',
  'NSExtensionPrincipalClass'=>'$(PRODUCT_MODULE_NAME).SampleHandler',
  'NSExtensionAttributes'=>{'RPBroadcastProcessMode'=>'RPBroadcastProcessModeSampleBuffer'}}
},'Broadcast/Info.plist')
target = project.new_target(:app_extension, 'Broadcast', :ios, '15.0')
target.add_file_references([project.main_group.new_file('Broadcast/SampleHandler.swift')])
target.build_configurations.each do |config|
  main = app.build_configurations.find { |c| c.name == config.name }.build_settings
  config.build_settings.merge!({'PRODUCT_NAME'=>'Broadcast','EXECUTABLE_NAME'=>'Broadcast','PRODUCT_MODULE_NAME'=>'Broadcast',
    'PRODUCT_BUNDLE_IDENTIFIER'=>'com.kosolola.app.broadcast',
    'INFOPLIST_FILE'=>'Broadcast/Info.plist','SWIFT_VERSION'=>'5.0','SKIP_INSTALL'=>'YES',
    'CODE_SIGN_ENTITLEMENTS'=>'Broadcast/Broadcast.entitlements',
    'APPLICATION_EXTENSION_API_ONLY'=>'YES','LD_RUNPATH_SEARCH_PATHS'=>'$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks'})
  %w[CURRENT_PROJECT_VERSION MARKETING_VERSION DEVELOPMENT_TEAM IPHONEOS_DEPLOYMENT_TARGET].each do |k|
    config.build_settings[k] = main[k] if main[k]
  end
end
objects = Xcodeproj::Project::Object
pkg = project.new(objects::XCRemoteSwiftPackageReference)
pkg.repositoryURL = 'https://github.com/livekit/client-sdk-swift.git'
pkg.requirement = {'kind'=>'exactVersion','version'=>'2.21.0'}
project.root_object.package_references << pkg
product = project.new(objects::XCSwiftPackageProductDependency)
product.package = pkg
product.product_name = 'LiveKit'
target.package_product_dependencies << product
link = project.new(objects::PBXBuildFile)
link.product_ref = product
target.frameworks_build_phase.files << link
app.add_dependency(target)
phase = app.new_copy_files_build_phase('Embed App Extensions')
phase.dst_subfolder_spec = '13'
phase.add_file_reference(target.product_reference, true)
project.save
