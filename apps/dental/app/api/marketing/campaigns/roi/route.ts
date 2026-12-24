import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { resolveClinicContext } from '@/lib/clinic';
import { forbiddenIfMissingPermission } from '@/lib/permissions';
import { verifyClinicAccess } from '@/lib/auth/verify-clinic-access';
import { buildChannelRoi } from '@/lib/calc/channel-roi';
import { ALL_TIME_START } from '@/lib/calc/period';
import { toClinicDateISO } from '@/lib/date-utils';
import type { CampaignROI, CampaignROIResponse } from '@/hooks/use-campaign-roi';
import { readCampaignRows, type CampaignRow } from '../campaign-rows';

export const dynamic = 'force-dynamic';

function statusOf(campaign: CampaignRow): CampaignROI['status'] {
  if (campaign.is_archived) return 'archived';
  return campaign.is_active ? 'active' : 'inactive';
}

/**
 * GET /api/marketing/campaigns/roi
 *
 * Return of each campaign in a period: what was spent on it and what its new patients paid.
 * The marketing money without a campaign comes in the summary, never shared among them.
 *
 * Query params: clinicId, startDate, endDate, includeArchived, platformId
 */
export async function GET(request: NextRequest) {
  try {
    const cookieStore = cookies();
    const searchParams = request.nextUrl.searchParams;

    const clinicContext = await resolveClinicContext({
      requestedClinicId: searchParams.get('clinicId'),
      cookieStore,
    });

    if ('error' in clinicContext) {
      return NextResponse.json(
        { error: clinicContext.error.message },
        { status: clinicContext.error.status }
      );
    }

    const { clinicId, userId } = clinicContext;
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'campaigns.view');
    if (forbidden) return forbidden;
    // The Convex bridge has no RLS and the clinic comes from the address, so it is checked again
    if (!(await verifyClinicAccess(userId, clinicId))) {
      return NextResponse.json({ error: 'You do not have access to this clinic' }, { status: 403 });
    }

    const includeArchived = searchParams.get('includeArchived') === 'true';
    const platformId = searchParams.get('platformId');
    const today = toClinicDateISO();
    const endDate = searchParams.get('endDate') || today;
    const period = {
      from: searchParams.get('startDate') || ALL_TIME_START,
      // Advertising dated later this month has not brought anyone yet
      to: endDate < today ? endDate : today,
    };

    const rows = await readCampaignRows(clinicId, period);
    const { channels, withoutCampaignCents } = buildChannelRoi({ ...period, ...rows });
    const resultOf = new Map(channels.map((channel) => [channel.campaign.id, channel]));
    const platformOf = new Map(rows.categories.map((category) => [String(category.id), category]));

    const data = rows.campaigns
      .filter((campaign) => includeArchived || !campaign.is_archived)
      .filter((campaign) => !platformId || campaign.platform_id === platformId)
      .map((campaign): CampaignROI => {
        const { patients = 0, revenueCents = 0, investmentCents = 0, roi } = resultOf.get(campaign.id) ?? {};
        const platform = platformOf.get(String(campaign.platform_id));

        return {
          id: campaign.id,
          name: campaign.name,
          platform_id: campaign.platform_id,
          // Without a platform the screen shows nothing here: this text is never translated.
          platform_name: platform?.display_name || platform?.name || '',
          investmentCents,
          revenueCents,
          patientsCount: patients,
          roi: roi?.value ?? null,
          avgRevenuePerPatientCents: patients > 0 ? Math.round(revenueCents / patients) : 0,
          status: statusOf(campaign),
        };
      });

    const total = (key: 'investmentCents' | 'revenueCents' | 'patientsCount') =>
      data.reduce((sum, campaign) => sum + campaign[key], 0);
    const investmentCents = total('investmentCents');
    const revenueCents = total('revenueCents');
    // A platform alone does not answer for the money that has no campaign
    const looseCents = platformId ? 0 : withoutCampaignCents;
    const answer: CampaignROIResponse = {
      data,
      summary: {
        totalInvestmentCents: investmentCents + looseCents,
        withoutCampaignCents: looseCents,
        totalRevenueCents: revenueCents,
        totalPatientsCount: total('patientsCount'),
        averageROI: investmentCents > 0 ? ((revenueCents - investmentCents) / investmentCents) * 100 : null,
        totalCampaigns: data.length,
      },
    };
    return NextResponse.json(answer);
  } catch (error) {
    console.error('Unexpected error in GET /api/marketing/campaigns/roi:', error);
    return NextResponse.json({ error: 'Failed to calculate the return of the campaigns' }, { status: 500 });
  }
}
