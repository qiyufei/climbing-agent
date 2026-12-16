export default defineAppConfig({
  pages: [
    'pages/launch/index',
    'pages/welcome/index',
    'pages/onboarding/index',
    'pages/plan/index',
    'pages/chat/index',
    'pages/versions/index',
    'pages/settings/index',
  ],
  window: {
    backgroundTextStyle: 'dark',
    backgroundColor: '#0b0e12',
    navigationBarBackgroundColor: '#0b0e12',
    navigationBarTitleText: '岩伴',
    navigationBarTextStyle: 'white',
    navigationStyle: 'custom',
  },
})
