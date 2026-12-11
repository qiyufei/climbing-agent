import { PropsWithChildren } from 'react'
import { useLaunch } from '@tarojs/taro'
import { useAppStore } from './store/app'

import './app.scss'

function App({ children }: PropsWithChildren<any>) {
  useLaunch(() => {
    useAppStore.getState().hydrate()
  })

  return children
}

export default App
