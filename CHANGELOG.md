# Change Log
All notable changes to the "mojolicious" extension will be documented in this file.

Check [Keep a Changelog](http://keepachangelog.com/) for recommendations on how to structure this file.

## 2.0.0
- Removed the "Perl (Mojolicious)" language, the extension no longer touches Perl files in any way. If you have
  `perl+mojolicious` in your `files.associations` setting, please remove it.
- Rewrote the template grammar to follow the `Mojo::Template` parser
  - Perl lines can be indented freely
  - Added support for comments, `%%` and `<%%` replacements, `begin`/`end` blocks and escaped newlines
  - Added support for template syntax inside of HTML attributes, HTML comments, `<script>` and `<style>`
  - Perl code can no longer leak out of tags and break the highlighting of the rest of the template
- Added support for `.mt` files
- Toggling comments now uses `%#` in templates
- VS Code 1.75 or newer is now required

## 1.3.0
- Fixed language configuration

## 1.0.0
- Initial release
