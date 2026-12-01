"""Moderate public display names locally."""
import re

from badwords import Options, ProfanityFilter


_display_name_filter = ProfanityFilter()
_display_name_filter.init(options=Options(
    split_on_punctuation=True, collapse_repeats=True, leetspeak=True,
))

# Common insults in languages outside the packaged dictionaries.
_display_name_filter.add_words([
    'شرموطة', 'قحبة', 'كس امك',
    '他妈的', '傻逼', '婊子', '操你妈',
    'चूतिया', 'मादरचोद', 'बहनचोद',
    'מניאק', 'בן זונה',
    'địt mẹ', 'đụ má', 'con đĩ',
    'putang ina', 'tangina',
])


def has_offensive_name(name: str) -> bool:
    # These terms are also established given names or surnames. Prefer accepting
    # them in a multi-part name while still checking the other words and phrases.
    known_names = {'pinto', 'dick', 'dyke'} if len(name.split()) > 1 else set()
    # Omit optional Arabic vowel marks and elongation before matching.
    comparable = re.sub(r'[\u0640\u064b-\u065f\u0670]', '', name)
    return any(match.word.casefold() not in known_names for match in _display_name_filter.find(comparable))
