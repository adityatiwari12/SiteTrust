import { sqliteService } from '../database/sqlite-service';
import type { AttendanceLog, DPREntry, User, WorkZone, Task, MaterialTransaction, Project } from '../types/models';

const INDIAN_NAMES = [
    'Rajesh Kumar', 'Sunita Devi', 'Manoj Yadav', 'Lakshmi Bai',
    'Amit Singh', 'Priyanka Kumari', 'Sanjay Paswan', 'Anita Shrivastava',
    'Ramesh Chauhan', 'Kavita Maurya', 'Deepak Vishwakarma', 'Meena Devi',
    'Suresh Prajapati', 'Babita Thakur', 'Vikram Rathore', 'Pooja Gupta',
    'Arjun Nishad', 'Sapna Verma', 'Vinod Kushwaha', 'Kiran Pal'
];

const WORK_ZONES = [
    { id: 'wz_1', name: 'Basement P1', name_hi: 'बेसमेंट P1' },
    { id: 'wz_2', name: 'Ground Floor - Wing A', name_hi: 'ग्राउंड फ्लोर - विंग ए' },
    { id: 'wz_3', name: 'First Floor - Wing B', name_hi: 'फर्स्ट फ्लोर - विंग बी' },
    { id: 'wz_4', name: 'Boundary Wall', name_hi: 'बाउंड्री वॉल' },
    { id: 'wz_5', name: 'External Plumbing', name_hi: 'एक्सटर्नल प्लंबिंग' }
];

const TASKS = [
    { id: 'tk_1', name: 'Excavation', name_hi: 'खुदाई' },
    { id: 'tk_2', name: 'R.C.C Casting', name_hi: 'आरसीसी कास्टिंग' },
    { id: 'tk_3', name: 'Brickwork', name_hi: 'ईंट का काम' },
    { id: 'tk_4', name: 'Plastering', name_hi: 'प्लास्टर' },
    { id: 'tk_5', name: 'Electrical Conduit', name_hi: 'इलेक्ट्रिकल पाइपिंग' }
];

const DPR_NOTES = [
    'M25 Grade concrete pouring completed for Column C12-C15. Vibrator used for proper compaction.',
    'Fe500D Reinforcement binding in progress for Slab S2. Bar bending schedule (BBS) strictly followed.',
    'Brickwork (1:4 mortar ratio) reached lintel level on North-West quadrant. Curing started.',
    'Double-coat plastering ongoing in Ground Floor Wing-A. Leveling checked with plumb-bob.',
    'Electrical conduit pipe laying complete for first floor. Pressure testing of plumbing lines successful.',
    'Formwork for beam B09 inspected for alignment and stability. Shuttering oil applied.',
    'Excavation for lift pit reached 2.5m depth. Soil strata found as hard rock.',
    'Ant-termite treatment applied to foundation surface before backfilling.'
];

const MATERIALS_LIST = [
    { name: 'Cement (UltraTech)', id: 'cement', unit: 'Bags' },
    { name: 'Steel (TATA Tiscon)', id: 'steel', unit: 'MT' },
    { name: 'River Sand', id: 'sand', unit: 'CFT' },
    { name: 'Bricks (Red)', id: 'bricks', unit: 'Nos' },
    { name: 'Electrical Pipes', id: 'elec_pipes', unit: 'm' },
    { name: 'PVC Fitting', id: 'pvc_fit', unit: 'Set' }
];

class MockDataService {
    async populateAll() {
        console.log('Starting mock data population...');

        try {
            await this.populateBaseEntities();
            await this.populateAttendance();
            await this.populateDPRs();
            await this.populateMaterials();
            await this.populateProjects();

            console.log('Mock data population complete!');
            return true;
        } catch (error) {
            console.error('Error populating mock data:', error);
            return false;
        }
    }

    private async populateBaseEntities() {
        // Users
        for (let i = 0; i < INDIAN_NAMES.length; i++) {
            const user: User = {
                id: `user_${i}`,
                name: INDIAN_NAMES[i],
                role: 'labour',
                phone: `9${Math.floor(Math.random() * 900000000 + 100000000)}`,
                is_active: 1,
                created_at: Date.now()
            };
            await sqliteService.upsertUser(user);
        }

        // Work Zones
        for (const wz of WORK_ZONES) {
            const zone: WorkZone = {
                id: wz.id,
                name: wz.name,
                name_hi: wz.name_hi,
                icon_name: 'construct',
                color: '#2563eb',
                is_active: 1,
                created_at: Date.now()
            };
            await sqliteService.upsertWorkZone(zone);
        }

        // Tasks
        for (const tk of TASKS) {
            const task: Task = {
                id: tk.id,
                name: tk.name,
                name_hi: tk.name_hi,
                icon_name: 'build',
                color: '#10b981',
                is_active: 1,
                created_at: Date.now()
            };
            await sqliteService.upsertTask(task);
        }
    }

    private async populateAttendance() {
        const now = Date.now();
        const MS_PER_DAY = 24 * 60 * 60 * 1000;

        for (let day = 0; day < 14; day++) {
            const dayTimestamp = now - (day * MS_PER_DAY);
            const startOfDay = new Date(dayTimestamp).setHours(0, 0, 0, 0);

            for (let i = 0; i < INDIAN_NAMES.length; i++) {
                const zone = WORK_ZONES[Math.floor(Math.random() * WORK_ZONES.length)];
                const task = TASKS[Math.floor(Math.random() * TASKS.length)];

                if (Math.random() > 0.3) {
                    const checkInTime = startOfDay + (8 * 3600 * 1000) + (Math.random() * 2 * 3600 * 1000);
                    const isLate = (checkInTime - startOfDay) > (9.5 * 3600 * 1000);

                    const logIn: AttendanceLog = {
                        id: `att_in_${day}_${i}`,
                        device_id: 'MOCK_DEVICE',
                        worker_id: `user_${i}`,
                        event_type: 'check_in',
                        event_at: checkInTime,
                        photo_local_path: 'mock_photo_path',
                        work_zone_id: zone.id,
                        task_id: task.id,
                        logged_by_user_id: 'mock_thekedaar',
                        logged_by_role: 'thekedaar',
                        is_late_entry: isLate ? 1 : 0,
                        synced: 1,
                        created_at: checkInTime
                    };
                    await sqliteService.createAttendance(logIn);

                    if (Math.random() > 0.4) {
                        const periodicTime = startOfDay + (13 * 3600 * 1000) + (Math.random() * 3600 * 1000);
                        await sqliteService.createAttendance({
                            ...logIn,
                            id: `att_p_${day}_${i}`,
                            event_type: 'check_in',
                            event_at: periodicTime,
                            created_at: periodicTime
                        });
                    }

                    if (Math.random() > 0.1) {
                        const checkOutTime = startOfDay + (17 * 3600 * 1000) + (Math.random() * 2 * 3600 * 1000);
                        await sqliteService.createAttendance({
                            ...logIn,
                            id: `att_out_${day}_${i}`,
                            event_type: 'check_out',
                            event_at: checkOutTime,
                            created_at: checkOutTime
                        });
                    }
                }
            }
        }
    }

    private async populateDPRs() {
        const now = Date.now();
        const MS_PER_DAY = 24 * 60 * 60 * 1000;

        for (let day = 0; day < 14; day++) {
            const dayTimestamp = now - (day * MS_PER_DAY);
            const count = 2 + Math.floor(Math.random() * 2);

            for (let i = 0; i < count; i++) {
                const captureTime = dayTimestamp + (10 * 3600 * 1000) + (i * 4 * 3600 * 1000);
                const dpr: DPREntry = {
                    id: `dpr_${day}_${i}`,
                    device_id: 'MOCK_DEVICE',
                    captured_at: captureTime,
                    captured_by_role: 'thekedaar',
                    photo_local_path: `https://picsum.photos/seed/dpr_${day}_${i}/800/600`,
                    work_zone_id: WORK_ZONES[Math.floor(Math.random() * WORK_ZONES.length)].id,
                    task_id: TASKS[Math.floor(Math.random() * TASKS.length)].id,
                    notes: DPR_NOTES[Math.floor(Math.random() * DPR_NOTES.length)],
                    is_late_entry: Math.random() > 0.8 ? 1 : 0,
                    synced: 1,
                    created_at: captureTime
                };
                await sqliteService.createDPR(dpr);
            }
        }
    }

    private async populateMaterials() {
        const now = Date.now();
        const MS_PER_DAY = 24 * 60 * 60 * 1000;

        for (let day = 0; day < 14; day++) {
            const dayTimestamp = now - (day * MS_PER_DAY);
            const txCount = 4 + Math.floor(Math.random() * 3);

            for (let j = 0; j < txCount; j++) {
                const mat = MATERIALS_LIST[Math.floor(Math.random() * MATERIALS_LIST.length)];
                const type = Math.random() > 0.4 ? 'consume' : 'issue';
                const isAnomaly = (day % 5 === 0 && j === 0 && type === 'consume');

                const tx: MaterialTransaction = {
                    id: `mat_${day}_${j}`,
                    device_id: 'MOCK_DEVICE',
                    transaction_type: type as any,
                    material_id: mat.id,
                    material_name: mat.name,
                    quantity: mat.unit === 'MT' ? Math.random() * 5 + 0.5 : Math.floor(Math.random() * 100 + 10),
                    unit: mat.unit,
                    work_zone_id: WORK_ZONES[Math.floor(Math.random() * WORK_ZONES.length)].id,
                    transaction_at: dayTimestamp + (j * 3600 * 1000),
                    logged_by_user_id: 'mock_thekedaar',
                    logged_by_role: 'thekedaar',
                    is_late_entry: Math.random() > 0.9 ? 1 : 0,
                    anomaly_flag: isAnomaly ? 1 : 0,
                    notes: isAnomaly ? 'Consumption logged with zero labor check-in.' : undefined,
                    synced: 1,
                    created_at: dayTimestamp
                };
                await sqliteService.createMaterialTransaction(tx);
            }
        }
    }

    private async populateProjects() {
        const sites = [
            { id: 'site_1', name: 'Pragati Heights', location: 'Greater Noida, West', progress: 65, status: 'active' },
            { id: 'site_2', name: 'Sankalp Residency', location: 'Gautam Budh Nagar', progress: 42, status: 'active' },
            { id: 'site_3', name: 'Vridhi Commercial', location: 'Noida Sector 62', progress: 18, status: 'delayed' },
            { id: 'site_4', name: 'Apex Sapphire', location: 'Indirapuram', progress: 89, status: 'active' }
        ];

        for (const site of sites) {
            const project: Project = {
                ...site,
                status: site.status as 'active' | 'delayed' | 'completed',
                thumbnail_url: `https://picsum.photos/seed/${site.id}/200/120`,
                is_active: 1,
                synced: 1,
                created_at: Date.now()
            };
            await sqliteService.upsertProject(project);
        }
    }
}

export const mockDataService = new MockDataService();
