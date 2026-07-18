/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import DashboardDelivery from './views/Dashboard';
import MessageCenter from './views/MessageCenter';
import StreamingWall from './views/StreamingWall';
import BatchRegister from './views/BatchRegister';
import BatchPublish from './views/BatchPublish';
import BatchNurture from './views/BatchNurture';
import ReferenceLibrary from './views/ReferenceLibrary';
import PublishedTracker from './views/PublishedTracker';
import AccountAssets from './views/AccountAssets';
import TaskCenter from './views/TaskCenter';
import DataCenter from './views/DataCenter';
import SmartEditor from './views/SmartEditor';
import BackupCenter from './views/BackupCenter';
import DeviceSlots from './views/DeviceSlots';
import NurtureSettings from './views/NurtureSettings';
import SystemSettings from './views/SystemSettings';
import CanvasWorkspace from './views/CanvasWorkspace';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<DashboardDelivery />} />
          <Route path="messages" element={<MessageCenter />} />
          <Route path="streaming" element={<StreamingWall />} />
          <Route path="register" element={<BatchRegister />} />
          <Route path="publish" element={<BatchPublish />} />
          <Route path="nurture" element={<BatchNurture />} />
          <Route path="nurture-settings" element={<NurtureSettings />} />
          <Route path="library" element={<ReferenceLibrary />} />
          <Route path="tracking" element={<PublishedTracker />} />
          <Route path="assets" element={<AccountAssets />} />
          <Route path="device-slots" element={<DeviceSlots />} />
          <Route path="backups" element={<BackupCenter />} />
          <Route path="tasks" element={<TaskCenter />} />
          <Route path="data" element={<DataCenter />} />
          <Route path="editor" element={<SmartEditor />} />
          <Route path="canvas" element={<CanvasWorkspace />} />
          <Route path="settings" element={<SystemSettings />} />
          
          {/* Catch all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
