import sys
sys.path.insert(0, 'e:/gis软件工程/足球/workspace/scripts')
from import_positions_fixed import import_match_positions

count = import_match_positions(3857255)
print(f'\n导入完成: {count} 个球员位置')
