"""
数据库连接测试
"""
import psycopg2

def test_db_connection():
    print("测试数据库连接...")
    
    DB_CONFIG = {
        'host': 'localhost',
        'port': 5432,
        'database': 'football_gis',
        'user': 'postgres',
        'password': 'postgres'
    }
    
    try:
        print("正在连接数据库...")
        conn = psycopg2.connect(**DB_CONFIG)
        cursor = conn.cursor()
        
        print("✓ 数据库连接成功!")
        
        # 测试查询
        print("\n测试查询...")
        
        # 检查表是否存在
        cursor.execute("""
            SELECT table_name 
            FROM information_schema.tables 
            WHERE table_schema = 'public'
            ORDER BY table_name
        """)
        tables = cursor.fetchall()
        print(f"\n数据库中的表 ({len(tables)} 个):")
        for table in tables:
            print(f"  - {table[0]}")
        
        # 检查关键表的数据
        key_tables = ['matches', 'events', 'player_positions', 'spatial_results']
        print("\n关键表数据统计:")
        for table in key_tables:
            try:
                cursor.execute(f"SELECT COUNT(*) FROM {table}")
                count = cursor.fetchone()[0]
                print(f"  - {table}: {count} 条记录")
            except Exception as e:
                print(f"  - {table}: 错误 - {e}")
        
        cursor.close()
        conn.close()
        
        return True
        
    except psycopg2.OperationalError as e:
        print(f"\n✗ 数据库连接失败!")
        print(f"错误: {e}")
        print("\n可能的原因:")
        print("1. PostgreSQL服务未启动")
        print("2. 数据库不存在")
        print("3. 用户名/密码错误")
        print("4. 端口5432被占用")
        return False
    except Exception as e:
        print(f"\n✗ 发生错误: {e}")
        return False

if __name__ == '__main__':
    test_db_connection()
