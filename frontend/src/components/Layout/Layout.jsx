import { Outlet } from 'react-router-dom'
import Sidebar from './Sidebar'
import Topbar from './Topbar'
import Notifications from '../UI/Notifications'

export default function Layout() {
  return (
    <div style={{ display:'flex', minHeight:'100vh', background:'var(--bg-void)' }}>
      <Sidebar/>
      <div style={{ flex:1, display:'flex', flexDirection:'column', minWidth:0 }}>
        <Topbar/>
        <main style={{ flex:1, padding:'24px', overflowY:'auto' }}>
          <Outlet/>
        </main>
      </div>
      <Notifications/>
    </div>
  )
}
