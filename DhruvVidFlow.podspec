require 'json'
pkg = JSON.parse(File.read(File.join(__dir__, 'package.json')))
Pod::Spec.new do |s|
  s.name = 'DhruvVidFlow'
  s.version = pkg['version']
  s.summary = 'Fabric video playback with AVPlayer'
  s.homepage = 'https://www.npmjs.com/package/@dhruv_codess/react-native-vidflow'
  s.author = 'Dhruv'
  s.license = { :type => 'MIT', :file => 'LICENSE' }
  s.source = { :http => "https://registry.npmjs.org/@dhruv_codess/react-native-vidflow/-/react-native-vidflow-#{s.version}.tgz", :flatten => true }
  s.platform = :ios, '15.1'
  s.source_files = 'ios/**/*.{h,mm}'
  s.frameworks = 'AVKit', 'AVFoundation', 'Security', 'MediaPlayer', 'Network'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  install_modules_dependencies(s)
end
