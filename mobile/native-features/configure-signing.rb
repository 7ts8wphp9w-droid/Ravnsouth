require 'xcodeproj'
p = Xcodeproj::Project.open(ARGV.fetch(0))
profiles = {'App'=>ARGV.fetch(1),'RavnsouthLiveActivities'=>ARGV.fetch(2)}
profiles.each do |name,profile|
  t = p.targets.find { |target| target.name == name }
  raise "Missing target #{name}" unless t
  t.build_configurations.each do |c|
    c.build_settings['DEVELOPMENT_TEAM']='2889S293KN'
    c.build_settings['CODE_SIGN_STYLE']='Manual'
    c.build_settings['CODE_SIGN_IDENTITY']='Apple Distribution'
    c.build_settings['PROVISIONING_PROFILE_SPECIFIER']=profile
  end
end
p.save
