const assert = require('assert');

// The regex from content.js:
const regex = /^#\/player\/([^/?#]+)\/([^/?#]+)\/([^/?#]+)/;

function testRegex() {
  // Test case 1: Normal URL
  const hash1 = '#/player/e30=/tt12345/tt12345:1:1';
  const match1 = hash1.match(regex);
  assert(match1 !== null);
  assert.strictEqual(match1[1], 'e30=');
  assert.strictEqual(match1[2], 'tt12345');
  assert.strictEqual(match1[3], 'tt12345:1:1');
  
  // Test case 2: URL with query string
  const hash2 = '#/player/e30=/tt12345/tt12345:1:1?query=123';
  const match2 = hash2.match(regex);
  assert(match2 !== null);
  assert.strictEqual(match2[1], 'e30=');
  assert.strictEqual(match2[2], 'tt12345');
  assert.strictEqual(match2[3], 'tt12345:1:1');
  
  // Test case 3: URL with base64 payload containing URL-safe characters (- and _)
  const hash3 = '#/player/eyJmb28iOiJiYXIifQ--/tt12345/tt12345:1:1';
  const match3 = hash3.match(regex);
  assert(match3 !== null);
  assert.strictEqual(match3[1], 'eyJmb28iOiJiYXIifQ--');
  
  // Test case 4: Invalid URL
  const hash4 = '#/discover';
  const match4 = hash4.match(regex);
  assert(match4 === null);
  
  console.log("All regex tests passed!");
}

testRegex();
