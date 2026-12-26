Pod::Spec.new do |s|
  s.name = 'AxeLayout'
  s.version = '0.1.0'
  s.summary = 'Report UIKit reserved regions to the Axe workspace.'
  s.license = 'MIT OR Apache-2.0'
  s.author = 'Axe contributors'
  s.homepage = 'https://github.com/popodidi/axe'
  s.source = { :path => '.' }
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '*.swift'
end
