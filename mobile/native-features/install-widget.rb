require 'xcodeproj'
project = Xcodeproj::Project.open(ARGV.fetch(0))
app = project.targets.find { |target| target.product_type == 'com.apple.product-type.application' }
raise 'Expected one iOS host application' unless app
raise 'Widget already exists' if project.targets.any? { |target| target.name == 'RavnsouthLiveActivities' }
widget = project.new_target(:app_extension, 'RavnsouthLiveActivities', :ios, '16.2')
feature_group = project.main_group.new_group('RavnsouthNativeFeatures', 'RavnsouthNativeFeatures')
attributes = feature_group.new_file('RavnActivityAttributes.swift')
app.source_build_phase.add_file_reference(attributes, true)
app.source_build_phase.add_file_reference(feature_group.new_file('RavnNativeFeatures.swift'), true)
widget.source_build_phase.add_file_reference(attributes, true)
widget_group = project.main_group.new_group('RavnsouthLiveActivities', 'RavnsouthLiveActivities')
widget.source_build_phase.add_file_reference(widget_group.new_file('RavnLiveWidget.swift'), true)
widget_group.new_file('Info.plist')
widget.build_configurations.each do |config|
  settings = config.build_settings
  settings['PRODUCT_BUNDLE_IDENTIFIER'] = 'com.ravnsouth.repbook.liveactivities'
  settings['PRODUCT_NAME'] = 'RavnsouthLiveActivities'
  settings['INFOPLIST_FILE'] = 'RavnsouthLiveActivities/Info.plist'
  settings['GENERATE_INFOPLIST_FILE'] = 'NO'
  settings['MARKETING_VERSION'] = '1.0.10'
  settings['CURRENT_PROJECT_VERSION'] = '25'
  settings['SWIFT_VERSION'] = '5.0'
  settings['IPHONEOS_DEPLOYMENT_TARGET'] = '16.2'
  settings['TARGETED_DEVICE_FAMILY'] = '1,2'
  settings['APPLICATION_EXTENSION_API_ONLY'] = 'YES'
  settings['SKIP_INSTALL'] = 'YES'
  settings['LD_RUNPATH_SEARCH_PATHS'] = ['$(inherited)', '@executable_path/Frameworks', '@executable_path/../../Frameworks']
end
app.add_dependency(widget)
embed = app.new_copy_files_build_phase('Embed Ravnsouth Live Activities')
embed.dst_subfolder_spec = '13'
embed.dst_path = ''
embed.add_file_reference(widget.product_reference,true).settings = {'ATTRIBUTES' => ['RemoveHeadersOnCopy','CodeSignOnCopy']}
project.save
puts 'Embedded a separate native WidgetKit extension for the Ravnsouth iOS host.'
