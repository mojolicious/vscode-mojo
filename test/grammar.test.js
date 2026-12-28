const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const oniguruma = require('vscode-oniguruma');
const {INITIAL, Registry, parseRawGrammar} = require('vscode-textmate');

const root = path.join(__dirname, '..');
const {contributes} = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));

const files = {
  'text.html.mojolicious': path.join(root, contributes.grammars[0].path),
  'text.html.derivative': require.resolve('tm-grammars/grammars/html-derivative.json'),
  'text.html.basic': require.resolve('tm-grammars/grammars/html.json'),
  'source.css': require.resolve('tm-grammars/grammars/css.json'),
  'source.js': require.resolve('tm-grammars/grammars/javascript.json'),
  'source.perl': require.resolve('tm-grammars/grammars/perl.json')
};

const registry = new Registry({
  onigLib: oniguruma.loadWASM(readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm'))).then(() => ({
    createOnigScanner: patterns => new oniguruma.OnigScanner(patterns),
    createOnigString: string => new oniguruma.OnigString(string)
  })),
  loadGrammar: async scope => (files[scope] ? parseRawGrammar(readFileSync(files[scope], 'utf8'), files[scope]) : null)
});

// Returns a function to look up the scopes for the first occurrence of a string
async function tokenize(template) {
  const grammar = await registry.loadGrammar('text.html.mojolicious');
  const tokens = [];
  let stack = INITIAL;
  let offset = 0;
  for (const line of template.split('\n')) {
    const result = grammar.tokenizeLine(line, stack);
    for (const token of result.tokens) tokens.push({end: offset + token.endIndex, scopes: token.scopes.join(' ')});
    stack = result.ruleStack;
    offset += line.length + 1;
  }
  return string => {
    const index = template.indexOf(string);
    assert.notEqual(index, -1, `"${string}" is not in the template`);
    return tokens.find(token => index < token.end).scopes;
  };
}

const TAG_BEGIN = /punctuation\.section\.embedded\.begin\.mojolicious/;
const TAG_END = /punctuation\.section\.embedded\.end\.mojolicious/;
const KEYWORD = /keyword\.control\.mojolicious/;
const ESCAPE = /constant\.character\.escape\.mojolicious/;
const PERL = /source\.perl/;
const TEMPLATE = /mojolicious .*(perl|mojolicious)/;

test('Perl files are left alone', () => {
  assert.deepEqual(contributes.languages.map(language => language.id), ['mojolicious']);
  assert.deepEqual(contributes.languages[0].extensions, ['.ep', '.epl', '.mt']);
  assert.deepEqual(contributes.grammars.map(grammar => grammar.scopeName), ['text.html.mojolicious']);
  assert.equal(contributes.grammars[0].injectTo, undefined);
});

test('Perl lines', async () => {
  const at = await tokenize("% my $a = 1;\n   %= $b\n\t%== $c\n%= it's $d\n<p>100% $e</p>");
  assert.match(at('% my'), TAG_BEGIN);
  assert.doesNotMatch(at('% my'), PERL);
  assert.match(at('$a'), /source\.perl variable/);
  assert.match(at('%= $b'), TAG_BEGIN);
  assert.match(at('$b'), PERL);
  assert.match(at('%== $c'), TAG_BEGIN);
  assert.match(at('$c'), PERL);
  assert.match(at('<p>'), /meta\.tag/);
  assert.doesNotMatch(at('% $e'), TEMPLATE);
});

test('Tags', async () => {
  const at = await tokenize('<b><%= $a =%></b><%== $b %><% # comment %><i>\n<% my $s = "open %><u>');
  assert.match(at('<%= '), TAG_BEGIN);
  assert.match(at('$a'), PERL);
  assert.match(at('=%>'), TAG_END);
  assert.match(at('</b>'), /meta\.tag/);
  assert.match(at('$b'), PERL);
  assert.match(at('# comment'), /comment.*\.perl/);
  assert.match(at('%><i>'), TAG_END);
  assert.match(at('<i>'), /meta\.tag/);
  assert.match(at('<u>'), /meta\.tag/);
  assert.doesNotMatch(at('<u>'), PERL);
});

test('Multi-line tags', async () => {
  const at = await tokenize('<%\n  %hash = (a => 1);\n  # comment\n  my $s = "open\n  %last = $x; %><p>\n<%= $foo\n%>\n% $y');
  assert.match(at('%hash'), PERL);
  assert.doesNotMatch(at('%hash'), TAG_BEGIN);
  assert.match(at('# comment'), /comment.*\.perl/);
  assert.match(at('%last'), PERL);
  assert.doesNotMatch(at('%last'), TAG_BEGIN);
  assert.match(at('$x'), PERL);
  assert.match(at('%><p>'), TAG_END);
  assert.match(at('<p>'), /meta\.tag/);
  assert.match(at('% $y'), TAG_BEGIN);
});

test('Comments', async () => {
  const at = await tokenize('  %# one <b>\n<%# two\n% three %><i>');
  assert.match(at('one'), /comment\.line\.mojolicious/);
  assert.match(at('<b>'), /comment\.line\.mojolicious/);
  assert.match(at('two'), /comment\.block\.mojolicious/);
  assert.match(at('% three'), /comment\.block\.mojolicious/);
  assert.doesNotMatch(at('% three'), TAG_BEGIN);
  assert.match(at('<i>'), /meta\.tag/);
});

test('Escapes', async () => {
  const at = await tokenize('  %% $a <%= $b %>\n<%%= $c %>\nfoo\\\nbar\\\\\nb\\az');
  assert.match(at('%% $a'), ESCAPE);
  assert.doesNotMatch(at('$a'), PERL);
  assert.match(at('$b'), PERL);
  assert.match(at('<%%'), ESCAPE);
  assert.doesNotMatch(at('$c'), PERL);
  assert.match(at('\\\nbar'), ESCAPE);
  assert.match(at('\\\\\n'), ESCAPE);
  assert.doesNotMatch(at('\\az'), ESCAPE);
});

test('Blocks', async () => {
  const at = await tokenize(
    '<% my $x = begin %>\n<% end %>\n%= tag p => begin\n% end\n<%= foo\n  bar => begin %>\n% $c->beginning; ending()'
  );
  assert.match(at('begin %>\n<% end'), KEYWORD);
  assert.match(at('end %>'), KEYWORD);
  assert.match(at('begin\n'), KEYWORD);
  assert.match(at('end\n<%= foo'), KEYWORD);
  assert.match(at('begin %>\n% $c'), KEYWORD);
  assert.doesNotMatch(at('beginning'), KEYWORD);
  assert.doesNotMatch(at('ending'), KEYWORD);
});

test('Template syntax inside of HTML, JavaScript and CSS', async () => {
  const at = await tokenize(`<a href="<%= url_for("a")->query(b => $a) %>" <%= $b %> class="x">
<!-- <%= $c %> -->
<script>
  % if ($d) {
  const foo = "<%= $e %>" + bar;
  % }
</script>
<style>
  p { color: <%= $f %>; width: 10px }
</style>
<div style="width: <%= $g %>px" onclick="foo('<%= $h %>')">last</div>`);
  for (const name of ['$a', '$b', '$c', '$d', '$e', '$f', '$g', '$h']) assert.match(at(name), PERL, name);
  assert.match(at('class'), /entity\.other\.attribute-name/);
  assert.match(at('const'), /source\.js/);
  assert.match(at('bar'), /source\.js/);
  assert.doesNotMatch(at('bar'), /string|perl/);
  assert.match(at('width: 10px'), /source\.css/);
  assert.doesNotMatch(at('last'), /string|source|meta\.tag/);
});
