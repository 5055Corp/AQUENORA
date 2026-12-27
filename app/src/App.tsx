import { useStore } from './store';
import { Onboarding } from './components/Onboarding';
import { Dashboard } from './components/Dashboard';
import { Auth, DeviceCode, Loading } from './components/Auth';
import { JoinTeam } from './components/TeamLogins';
import { ClaimShop } from './components/ClaimShop';

export default function App() {
  const { s, framed, toast } = useStore();
  const claiming = !!s.claimInvite && !s.claimStarted && !s.staffInvite && (s.screen === 'auth' || s.screen === 'onboarding');
  return (
    <div className="frame-outer">
      <div
        className="frame"
        style={{
          maxWidth: framed ? 420 : '100%',
          boxShadow: framed ? '0 0 0 1px var(--field), 0 20px 60px rgba(40,30,20,0.15)' : 'none',
        }}
      >
        {/* A "Claim your shop" link: the invite first, then sign-up and the pre-filled set-up steps. */}
        {claiming && <ClaimShop />}
        {s.screen === 'auth' && !claiming && <Auth />}
        {s.screen === 'loading' && <Loading />}
        {s.screen === 'device' && <DeviceCode />}
        {s.screen === 'onboarding' && !claiming && (s.staffInvite ? <JoinTeam /> : <Onboarding />)}
        {s.screen === 'app' && <Dashboard />}
        {toast && <div className="toast" role="status">{toast}</div>}
      </div>
    </div>
  );
}
