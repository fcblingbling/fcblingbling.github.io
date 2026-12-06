const { createHash } = require('crypto');
const { execFile } = require('child_process');

const API_BASE_URL = 'https://spl.torneopal.net/taso/rest';
const API_ACCEPT_KEY = '4h7dznqdxwtp3hsfdyf5r793uahfxy7x';
const API_HASH_KEY = 'ysnyp4h6e9egetkc3s3v';

const createApiError = (message, cause) => {
  const error = new Error(message, { cause });
  error.code = 'TORNEOPAL_API_ERROR';
  return error;
};

const createRequestHash = (endpoint, params) => {
  const query = Object.entries(params).map(([key, value]) => `&${key}=${value}`).join('');
  return createHash('sha256').update(`${endpoint}?${API_HASH_KEY}${query}`).digest('hex');
};

const parseResponse = (response, endpoint) => {
  try {
    return JSON.parse(response);
  } catch (error) {
    throw createApiError(`Torneopal ${endpoint} returned invalid JSON: ${error.message}`, error);
  }
};

const fetchUrl = async (endpoint, params) =>
  new Promise((resolve, reject) => {
    const hash = createRequestHash(endpoint, params);
    const query = new URLSearchParams({ ...params, hash }).toString();
    const url = `${API_BASE_URL}/${endpoint}?${query}`;

    execFile('curl', [
      '--fail',
      '--silent',
      '--show-error',
      url,
      '-H',
      'Referer: https://tulospalvelu.palloliitto.fi/',
      '-H',
      `accept: json/${API_ACCEPT_KEY}`,
      '-H',
      'Origin: https://tulospalvelu.palloliitto.fi',
      '-H',
      'user-agent: script'
    ], { maxBuffer: 1024 * 1024 * 5 }, (error, stdout, stderr) => {
      if (error) {
        reject(createApiError(`Torneopal ${endpoint} request failed: ${stderr.trim() || error.message}`, error));
      } else {
        resolve(stdout)
      }
    })
  });

module.exports = async (competitionId = 'lanhl23', categoryId = 'NH1') => {
  const matchesResponse = parseResponse(await fetchUrl('getMatches', {
    competition_id: competitionId,
    category_id: categoryId
  }), 'getMatches');
  if (!Array.isArray(matchesResponse.matches)) {
    throw createApiError(`Torneopal getMatches returned no matches for ${competitionId}/${categoryId}`);
  }
  const matches = matchesResponse.matches.filter(item => item.team_A_name === 'FC Bling Bling' || item.team_B_name === 'FC Bling Bling');
  if (!matches.length) {
    throw createApiError(`Torneopal getMatches returned no FC Bling Bling matches for ${competitionId}/${categoryId}`);
  }

  const categoryResponse = parseResponse(await fetchUrl('getCategory', {
    competition_id: competitionId,
    category_id: categoryId,
    exclude_fields: 'player_statistics'
  }), 'getCategory');
  const category = categoryResponse.category
  if (!Array.isArray(category?.groups) || !category.groups.length) {
    throw createApiError(`Torneopal getCategory returned no groups for ${competitionId}/${categoryId}`);
  }
  const group = category.groups.find(item => item.teams?.some(team => team.team_name === 'FC Bling Bling'))
  if (!group) {
    throw createApiError(`Torneopal getCategory has no FC Bling Bling team for ${competitionId}/${categoryId}`);
  }
  const teams = group.teams.sort((a, b) => a.current_standing > b.current_standing ? 1 : -1)
  const teamId = group.teams.find(item => item.team_name === 'FC Bling Bling').team_id
  const matchDetails = await Promise.all(matches.map(async item => fetchUrl('getMatch', {
    match_id: item.match_id
  })))
  const goalMakers = await matchDetails.reduce((result, item) => {

    const events = parseResponse(item, 'getMatch').match?.events;
    if (!Array.isArray(events)) {
      throw createApiError('Torneopal getMatch returned no events');
    }
    events
      .filter(matchItem => matchItem.team_id === teamId && matchItem.code === "maali")
      .map(matchItem => {
        result[matchItem.player_name] = (result[matchItem.player_name] ? result[matchItem.player_name] : 0) + 1
      })
    return result
  }, {})
  const goals = Object.keys(goalMakers).map(item => {
    const name = item.startsWith("(") ? item : (
      () => {
        const parts = item.split(" ")
        return `${parts[1]} ${parts[0].charAt(0)}.`
      }
    )()

    return { name, goals: goalMakers[item] }
  }).sort((a, b) => a.goals === b.goals ? (a.name < b.name ? -1 : 1) : (a.goals < b.goals ? 1 : -1))
  return {
    matches: matches,
    status: teams,
    goals
  }
}
