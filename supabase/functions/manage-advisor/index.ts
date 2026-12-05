import { createClient } from 'npm:@supabase/supabase-js@2.57.4';

const allowedOrigins = new Set([
  'https://crm-alvasd.pages.dev',
  'https://alva-crm-platform.crm-alvasd.pages.dev',
  'https://jeanmaxx.github.io',
  'http://localhost:8000',
  'http://127.0.0.1:8000',
]);

function corsHeaders(req: Request) {
  const origin = req.headers.get('origin') || '';
  const pagesPreview = /^https:\/\/[a-z0-9-]+\.crm-alvasd\.pages\.dev$/i.test(origin);
  return {
    'Access-Control-Allow-Origin': (allowedOrigins.has(origin) || pagesPreview) ? origin : 'https://crm-alvasd.pages.dev',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
    'Vary': 'Origin',
  };
}

function respond(req: Request, status: number, payload: Record<string, unknown>) {
  return new Response(JSON.stringify(payload), { status, headers: corsHeaders(req) });
}

function validPassword(password: string) {
  return password.length >= 8 && /[A-Z]/.test(password) && /[a-z]/.test(password)
    && /\d/.test(password) && /[^A-Za-z0-9]/.test(password);
}

function validBirthDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return false;
  return date.toISOString().slice(0, 10) === value && value <= new Date().toISOString().slice(0, 10);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  if (req.method !== 'POST') return respond(req, 405, { error: 'Método no permitido' });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const authorization = req.headers.get('Authorization');
    if (!authorization) return respond(req, 401, { error: 'Sesión requerida' });

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false },
    });
    const { data: authData, error: authError } = await callerClient.auth.getUser();
    if (authError || !authData.user) return respond(req, 401, { error: 'Sesión inválida' });

    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
    const { data: caller } = await admin.from('profiles')
      .select('id,organization_id,role,active')
      .eq('id', authData.user.id).single();
    if (!caller || caller.active !== true) return respond(req, 403, { error: 'Cuenta inactiva' });
    const { data: tenant, error: tenantError } = await admin.from('platform_tenants').select('status,suspension_reason,seat_limit').eq('organization_id', caller.organization_id).maybeSingle();
    if (tenantError) return respond(req,403,{error:'No se pudo verificar la organización'});
    if (tenant && ['suspended','cancelled'].includes(String(tenant.status))) {
      return respond(req, 403, { error: tenant.status === 'cancelled' ? 'El servicio de esta organización está cancelado' : ('El servicio de esta organización está suspendido' + (tenant.suspension_reason ? ': ' + tenant.suspension_reason : '')) });
    }
    const body = await req.json();
    const action = String(body.action || 'upsert');
    if (!['upsert','bootstrap','delete'].includes(action)) return respond(req,400,{error:'Acción inválida'});
    if (action === 'bootstrap') {
      // Initial setup only. An inactive technical account is not an invitation to create another.
      if (caller.role !== 'admin') return respond(req,403,{error:'Alta técnica inicial no autorizada'});
      const { data: technical, error: technicalError } = await admin.from('profiles').select('id')
        .eq('organization_id',caller.organization_id).eq('role','tech_admin').limit(1);
      if (technicalError || !Array.isArray(technical) || technical.length) {
        return respond(req,403,{error:'Alta técnica inicial no disponible'});
      }
      const { data: founders, error: foundersError } = await admin.from('profiles').select('id')
        .eq('organization_id',caller.organization_id).eq('role','admin').eq('active',true)
        .order('created_at').order('id').limit(1);
      if (foundersError || founders?.[0]?.id !== caller.id) return respond(req,403,{error:'Alta técnica inicial no autorizada'});
    } else if (caller.role !== 'tech_admin') {
      return respond(req,403,{error:'Solo el administrador técnico puede gestionar cuentas'});
    }
    const targetId = String(body.id || '');
    if (action === 'bootstrap' && (targetId || body.legacyId)) {
      return respond(req,400,{error:'La cuenta técnica inicial no puede vincular un usuario o expediente existente'});
    }

    let existingBirthDate: string | null = null;
    if (targetId) {
      const { data: target } = await admin.from('profiles').select('id,organization_id,role,birth_date').eq('id',targetId).single();
      if (!target || target.organization_id !== caller.organization_id) return respond(req,403,{error:'La cuenta no pertenece a esta organización'});
      existingBirthDate = target.birth_date || null;
    }

    if (action === 'delete') {
      if (!targetId) return respond(req, 400, { error: 'Falta el asesor' });
      if (targetId === authData.user.id) return respond(req, 400, { error: 'No puedes eliminar tu propia cuenta' });
      const { error } = await admin.auth.admin.deleteUser(targetId);
      if (error) throw error;
      return respond(req, 200, { ok: true });
    }

    const fullName = String(body.fullName || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const city = String(body.city || '').trim();
    const role = action === 'bootstrap' ? 'tech_admin' : body.role === 'tech_admin' ? 'tech_admin' : body.role === 'admin' ? 'admin' : 'advisor';
    const active = action === 'bootstrap' || body.active !== false;
    const requestedId = targetId;
    const legacyId = String(body.legacyId || '') || null;
    if (!fullName || !email) return respond(req, 400, { error: 'Nombre y correo son obligatorios' });
    if (!requestedId && !validPassword(password)) return respond(req, 400, { error: 'La contraseña temporal no cumple los requisitos' });
    if (action === 'upsert' && role === 'tech_admin' && requestedId !== caller.id) {
      return respond(req, 403, { error: 'No puedes asignar el acceso técnico a otra cuenta' });
    }
    if (requestedId === authData.user.id && (role !== 'tech_admin' || !active)) return respond(req, 400, { error: 'No puedes quitar tu propio acceso de administrador' });

    let birthDate = existingBirthDate;
    if (caller.role === 'tech_admin' && Object.prototype.hasOwnProperty.call(body, 'birthDate')) {
      const requestedBirthDate = body.birthDate === null || body.birthDate === '' ? null : String(body.birthDate);
      if (requestedBirthDate && !validBirthDate(requestedBirthDate)) return respond(req,400,{error:'Fecha de nacimiento inválida'});
      birthDate = requestedBirthDate;
    }

    let userId = requestedId;
    if (!userId && tenant?.seat_limit) {
      const { data: activeProfiles, error: activeProfilesError } = await admin.from('profiles')
        .select('id')
        .eq('organization_id', caller.organization_id)
        .eq('active', true);
      if (activeProfilesError) throw activeProfilesError;
      if ((activeProfiles || []).length >= Number(tenant.seat_limit)) {
        return respond(req, 409, { error: 'La organización alcanzó su límite de usuarios activos. Amplía el plan o desactiva una cuenta antes de crear otra.' });
      }
    }
    if (!userId) {
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName, portal: 'internal' },
      });
      if (error) throw error;
      userId = data.user.id;
    } else {
      const attributes: Record<string, unknown> = { email, user_metadata: { full_name: fullName } };
      if (password) {
        if (!validPassword(password)) return respond(req, 400, { error: 'La nueva contraseña no cumple los requisitos' });
        attributes.password = password;
      }
      const { error } = await admin.auth.admin.updateUserById(userId, attributes);
      if (error) throw error;
    }

    const { error: profileError } = await admin.from('profiles').upsert({
      id: userId,
      organization_id: caller.organization_id,
      legacy_id: legacyId,
      email,
      full_name: fullName,
      city: city || null,
      role,
      active,
      birth_date: birthDate,
    }, { onConflict: 'id' });
    if (profileError) {
      if (!requestedId) await admin.auth.admin.deleteUser(userId);
      throw profileError;
    }

    if (legacyId) {
      for (const table of ['collaborators', 'leads', 'clients', 'agenda_events']) {
        const { error } = await admin.from(table)
          .update({ advisor_id: userId, legacy_advisor_id: null })
          .eq('organization_id', caller.organization_id)
          .eq('legacy_advisor_id', legacyId);
        if (error) throw error;
      }
    }

    return respond(req, 200, { ok: true, userId, email });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error inesperado';
    return respond(req, 400, { error: message });
  }
});
