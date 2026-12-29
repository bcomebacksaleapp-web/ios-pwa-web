// @vitest-environment happy-dom
// Smoke test of the real React UI: walks the main Phase 1 flow and every screen, failing on any render error.
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../src/App';
import { AppProvider } from '../src/app/ctx';
import { clearAll } from '../src/db';
import { loadAll } from '../src/repo';

vi.stubGlobal('__APP_VERSION__', 'test');

async function nav(hash: string) {
  await act(async () => {
    location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await new Promise((r) => setTimeout(r, 30));
  });
}

const typeIn = (label: RegExp, value: string, root: HTMLElement = document.body) => {
  const el = within(root).getByLabelText(label) as HTMLInputElement;
  fireEvent.change(el, { target: { value } });
};

afterEach(cleanup);

describe('UI flow', () => {
  it('creates a project, captures, reads back, converts, and opens every screen', async () => {
    await clearAll();
    const errors: unknown[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...a) => errors.push(a));
    window.confirm = () => true;
    await nav('/');
    render(<AppProvider><App /></AppProvider>);
    await screen.findByText(/เริ่มจากสร้างโครงการแรก/);

    await nav('/projects?new=1');
    const dlg = await screen.findByRole('dialog');
    typeIn(/รหัสโครงการ/, 'P-01', dlg);
    typeIn(/ชื่อโครงการ/, 'Factory A', dlg);
    await act(async () => fireEvent.click(within(dlg).getByRole('button', { name: 'บันทึก' })));
    await screen.findByText('ผู้เกี่ยวข้อง');

    await nav('/capture');
    await screen.findByText(/ทวนคำสั่ง รอบที่ 1/);
    typeIn(/ชื่องาน/, 'Order DB16');
    typeIn(/ผู้ให้คำสั่ง/, 'Tanaka');
    typeIn(/สิ่งที่ผมได้ยิน/, 'DB16 ยาว 12 เมตร 50 เส้น');
    typeIn(/สิ่งที่ผมพูดทวน/, 'DB16 ยาว 12 เมตร');
    typeIn(/สิ่งที่แจ้งกลับมา/, 'ไม่ใช่ 10 เมตร');
    await act(async () => fireEvent.click(screen.getByRole('radio', { name: /สื่อสารคลาดเคลื่อน/ })));
    typeIn(/รายละเอียดที่คลาดเคลื่อน/, '12 vs 10 m');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /บันทึกรอบนี้/ })));
    await screen.findByText(/ทวนคำสั่ง รอบที่ 2/);
    typeIn(/สิ่งที่ผมพูดทวน/, 'DB16 ยาว 10 เมตร');
    typeIn(/สิ่งที่แจ้งกลับมา/, 'ถูกต้อง');
    await act(async () => fireEvent.click(screen.getByRole('radio', { name: /สื่อสารตรงกัน/ })));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /บันทึกรอบนี้/ })));
    await screen.findByText(/ทวนคำสั่ง รอบที่ 3/);

    let d = await loadAll();
    expect(d.tasks).toHaveLength(1);
    expect(d.rounds.map((r) => r.status).sort()).toEqual(['matched', 'mismatch']);

    await act(async () => fireEvent.click(screen.getByRole('button', { name: /เป็นบันทึกเต็ม/ })));
    await waitFor(() => expect(location.hash).toContain('tab=incoming'));
    await screen.findByText('C. ทวนคำสั่ง & Feedback');
    d = await loadAll();
    expect(d.tasks[0].mode).toBe('pro');

    // Confirm requirement
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /ยืนยันคำสั่ง \(Confirm Requirement\)/ })));
    const vdlg = await screen.findByRole('dialog');
    typeIn(/ขอบเขตงานที่ยืนยัน/, 'DB16 ยาว 10 เมตร 50 เส้น', vdlg);
    await act(async () => fireEvent.click(within(vdlg).getByRole('button', { name: 'บันทึก Version' })));
    await waitFor(async () => expect((await loadAll()).versions).toHaveLength(1));

    const id = d.tasks[0].id;
    for (const tab of ['overview', 'outgoing', 'points', 'execution', 'errors', 'history']) {
      await nav(`/task/${id}?tab=${tab}`);
      await screen.findByText(d.tasks[0].recordNo);
    }
    await nav(`/task/${id}?tab=overview`);
    await screen.findByText('ห่วงโซ่การสื่อสาร');
    for (const r of ['/', '/verify', '/verify?f=mismatch', '/analytics', '/errors', '/error/new', '/settings', `/project/${d.projects[0].id}`, `/task/new`]) {
      await nav(r);
    }
    await screen.findByText(/บันทึกคำสั่งใหม่/);

    // Demo page: load, open a scenario, then remove
    await nav('/demo');
    await act(async () => fireEvent.click(await screen.findByRole('button', { name: /โหลดตัวอย่าง/ })));
    await waitFor(() => expect(screen.getAllByRole('button', { name: /เปิดดูสถานการณ์นี้/ })).toHaveLength(16), { timeout: 5000 });
    const open = screen.getAllByRole('button', { name: /เปิดดูสถานการณ์นี้/ });
    await act(async () => fireEvent.click(open[2]));
    await screen.findByText(/ข้อมูลตัวอย่าง \(DEMO\)/);
    await screen.findByText(/ข้อมูลเริ่มคลาดเคลื่อนที่/);
    await nav('/');
    await nav('/demo');
    await act(async () => fireEvent.click(await screen.findByRole('button', { name: /ลบตัวอย่าง/ })));
    await waitFor(async () => expect((await loadAll()).projects.some((p) => p.demo)).toBe(false));
    spy.mockRestore();
    expect(errors.filter((e) => !String(e).includes('act('))).toEqual([]);
  }, 30000);
});
