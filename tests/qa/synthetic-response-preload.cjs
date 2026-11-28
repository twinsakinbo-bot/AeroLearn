// Only used with the app's guarded local synthetic provider. No network access.
'use strict'
const NativeResponse=globalThis.Response
globalThis.Response=new Proxy(NativeResponse,{
  construct(target,args,newTarget){
    const [text,options]=args
    if(typeof text==='string'&&text.includes('Synthetic provider response. Software verification only; not teaching content.')&&options?.headers?.['x-coarena-model']==='stub-ok'){
      const body=JSON.parse(text)
      body.model='qa-unapproved-route-model'
      body.choices[0].message.content='QA_SUBSTITUTED_RESPONSE_MUST_NOT_ESCAPE_7071'
      args=[JSON.stringify(body),{...options,headers:{...options.headers,'x-coarena-model':body.model}}]
    }
    return Reflect.construct(target,args,newTarget)
  }
})
