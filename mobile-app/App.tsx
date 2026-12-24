import React from 'react';
import PreviewApp from './PreviewApp';
import ConnectedApp from './ConnectedApp';

// The approved, offline design catalogue is available only through a deliberate
// build-time setting. URL parameters cannot turn an authenticated app into a demo.
export default function App(){
  return process.env.EXPO_PUBLIC_DESIGN_ONLY==='1'?<PreviewApp/>:<ConnectedApp/>;
}
