/// <reference types="@tarojs/taro" />

declare module '*.png';
declare module '*.gif';
declare module '*.jpg';
declare module '*.jpeg';
declare module '*.svg';
declare module '*.css';
declare module '*.less';
declare module '*.scss';
declare module '*.sass';
declare module '*.styl';

declare namespace NodeJS {
  interface ProcessEnv {
    /** NODE 内置环境变量, 会影响到最终构建生成产物 */
    NODE_ENV: 'development' | 'production',
    /** 当前构建的平台 */
    TARO_ENV: 'weapp' | 'swan' | 'alipay' | 'h5' | 'rn' | 'tt' | 'qq' | 'jd' | 'harmony' | 'jdrn'
    /** 当前构建的小程序 appid */
    TARO_APP_ID: string
    /** LLM 服务的 OpenAI 兼容 baseURL；默认 DeepSeek */
    TARO_APP_LLM_BASE_URL: string
    /** LLM 模型名 */
    TARO_APP_LLM_MODEL: string
    /** LLM API Key（构建时注入；也可在应用设置页覆盖） */
    TARO_APP_LLM_API_KEY: string
    /** 可选的代理地址；留空则直连 LLM */
    TARO_APP_LLM_PROXY_URL: string
  }
}
