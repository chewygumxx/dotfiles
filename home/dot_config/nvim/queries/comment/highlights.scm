; vim:set expandtab shiftwidth=2 filetype=query:
; SPDX-License-Identifier: (0BSD OR CC0-1.0)
;
;
; ~chewygumxx/dotfiles.git
; ::: :/home/dot_config/nvim/queries/comment/highlights.scm
;
;
;
; Tree-sitter query for https://github.com/stsewd/tree-sitter-comment
;
; Header
;
; Each pattern captures one token and asks #header-role? which part of a
; header line it is: a pattern sequencing the tokens instead would have the
; query cursor try every ordered choice of them from a comment.
;
; ~chewygumxx/dotfiles.git
("text" @comment.header.repo.owner
  (#header-role? @comment.header.repo.owner "repo.owner"))

("text" @comment.header.repo.solidus
  (#eq? @comment.header.repo.solidus "/")
  (#header-role? @comment.header.repo.solidus "repo.solidus"))

("text" @comment.header.repo.name
  (#header-role? @comment.header.repo.name "repo.name"))

("text" @comment.header.repo.dot
  (#eq? @comment.header.repo.dot ".")
  (#header-role? @comment.header.repo.dot "repo.dot"))

("text" @comment.header.repo.ext
  (#eq? @comment.header.repo.ext "git")
  (#header-role? @comment.header.repo.ext "repo.ext"))

; ::: :/home/dot_config/nvim/queries/comment/highlights.scm
("text" @comment.header.path.prepend
  (#eq? @comment.header.path.prepend ":")
  (#header-role? @comment.header.path.prepend "path.prepend"))

("text" @comment.header.path.start
  (#any-of? @comment.header.path.start ":" "/")
  (#header-role? @comment.header.path.start "path.start"))

("text" @comment.header.path.root_dir
  (#header-role? @comment.header.path.root_dir "path.root_dir"))

("text" @comment.header.path.sep
  (#eq? @comment.header.path.sep "/")
  (#header-role? @comment.header.path.sep "path.sep"))

("text" @comment.header.path.subdir
  (#header-role? @comment.header.path.subdir "path.subdir"))

("text" @comment.header.path.base
  (#header-role? @comment.header.path.base "path.base"))

("text" @comment.header.path.dot
  (#eq? @comment.header.path.dot ".")
  (#header-role? @comment.header.path.dot "path.dot"))

("text" @comment.header.path.ext
  (#lua-match? @comment.header.path.ext "^[%w_]+$")
  (#header-role? @comment.header.path.ext "path.ext"))

; From https://github.com/nvim-treesitter/nvim-treesitter/blob/master/queries/comment/highlights.scm
; TODO(@chewygumxx): Yeet
((tag
  (name) @comment.todo @nospell
  ("(" @punctuation.bracket
    (user) @constant
    ")" @punctuation.bracket)?
  ":" @punctuation.delimiter)
  (#any-of? @comment.todo "TODO" "WIP"))

; TODO
("text" @comment.todo @nospell
  (#any-of? @comment.todo "TODO" "WIP"))

; NOTE(@chewygumxx): Yeet
((tag
  (name) @comment.note @nospell
  ("(" @punctuation.bracket
    (user) @constant
    ")" @punctuation.bracket)?
  ":" @punctuation.delimiter)
  (#any-of? @comment.note "NOTE" "XXX" "INFO" "DOCS" "PERF" "TEST"))

; NOTE
("text" @comment.note @nospell
  (#any-of? @comment.note "NOTE" "XXX" "INFO" "DOCS" "PERF" "TEST"))

; HACK(@chewygumxx): Yeet
((tag
  (name) @comment.warning @nospell
  ("(" @punctuation.bracket
    (user) @constant
    ")" @punctuation.bracket)?
  ":" @punctuation.delimiter)
  (#any-of? @comment.warning "HACK" "WARNING" "WARN" "FIX"))

; HACK
("text" @comment.warning @nospell
  (#any-of? @comment.warning "HACK" "WARNING" "WARN" "FIX"))

; FIXME(@chewygumxx): Yeet
((tag
  (name) @comment.error @nospell
  ("(" @punctuation.bracket
    (user) @constant
    ")" @punctuation.bracket)?
  ":" @punctuation.delimiter)
  (#any-of? @comment.error "FIXME" "BUG" "ERROR"))

; FIXME
("text" @comment.error @nospell
  (#any-of? @comment.error "FIXME" "BUG" "ERROR"))

; Issue number (#123)
("text" @number
  (#lua-match? @number "^#[0-9]+$"))

; https://github.com
(uri) @string.special.url @nospell
