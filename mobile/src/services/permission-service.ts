/**
 * Permission Service
 * Central RBAC logic for the application.
 */

import { authService } from './auth-service';
import type { UserRole } from '../types/models';

type Resource = 'dpr' | 'attendance' | 'material' | 'drawings' | 'reports';
type Action = 'create' | 'view' | 'edit' | 'delete' | 'approve';

class PermissionService {

    /**
     * Check if current user can perform an action on a resource
     */
    can(action: Action, resource: Resource): boolean {
        const role = authService.getRole();
        return this.checkPermission(role, action, resource);
    }

    private checkPermission(role: UserRole, action: Action, resource: Resource): boolean {
        // Site Engineer has full access except destructive actions on core records which are generally restricted system-wide
        if (role === 'engineer') {
            // Engineers can do almost everything
            return true;
        }

        if (role === 'thekedaar') {
            switch (resource) {
                case 'dpr':
                case 'attendance':
                case 'material':
                    // Can create (append) and view
                    return action === 'create' || action === 'view';

                case 'drawings':
                    // Can only view drawings
                    return action === 'view';

                case 'reports':
                    // Limited reports
                    return action === 'view';

                default:
                    return false;
            }
        }

        if (role === 'labour') {
            // Labour has NO access
            return false;
        }

        return false;
    }

    /**
     * Check if user can view a specific screen
     */
    canViewScreen(screenName: string): boolean {
        const role = authService.getRole();

        const commonScreens = ['Home', 'Profile', 'Settings'];
        const labourScreens = []; // Labour shouldn't use the app directly

        // Thekedaar can see:
        const thekedaarScreens = [
            'Home', 'DPRCapture', 'Attendance', 'MaterialFlow', 'NakshaViewer'
        ];

        // Engineer can see everything
        if (role === 'engineer') return true;

        if (role === 'thekedaar') {
            return thekedaarScreens.includes(screenName);
        }

        if (role === 'labour') {
            return false;
        }

        return false;
    }

    getRoleName(role: UserRole): string {
        switch (role) {
            case 'engineer': return 'Site Engineer';
            case 'thekedaar': return 'Thekedaar';
            case 'labour': return 'Labour';
            default: return 'Guest';
        }
    }
}

export const permissionService = new PermissionService();
